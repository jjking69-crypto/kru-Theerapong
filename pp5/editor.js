/* กรอก ปพ.5 / ปพ.6 ในระบบ และสร้างไฟล์ Excel ไปกรอกในคอมพิวเตอร์ */
(function () {
  'use strict';

  var M = function () { return window.PP5Model; };
  var ed = null;   // { kind, data, oldKey, section, dirty, intent }
  var ctx = null;

  var PREFIX = ['', 'เด็กชาย', 'เด็กหญิง', 'นาย', 'นางสาว'];
  var SEX = ['', 'ชาย', 'หญิง'];
  var STATUS = ['ปกติ', 'ย้ายออก', 'ออกกลางคัน', 'พักการเรียน'];
  var CHAR_OPT = ['', 'ดีเยี่ยม', 'ดี', 'ผ่าน', 'ไม่ผ่าน'];
  var COMP_OPT = ['', 'ดีเยี่ยม', 'ดี', 'พอใช้', 'ปรับปรุง'];
  var ACT_OPT = ['', 'ผ.', 'มผ.'];

  function esc(v) { return ctx.esc(v); }
  function norm(s) { return String(s || '').replace(/\s+/g, ''); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  var SECTIONS = {
    pp5: [['info', 'ข้อมูลวิชา'], ['roster', 'นักเรียน'], ['ind', 'ตัวชี้วัด'], ['scores', 'คะแนน'], ['att', 'เวลาเรียน'], ['char', 'คุณลักษณะ'], ['rtw', 'อ่านคิดเขียน'], ['act', 'กิจกรรม']],
    pp6: [['info', 'ข้อมูลห้อง'], ['roster', 'นักเรียน'], ['subj', 'รายวิชา'], ['t1', 'คะแนนภาค 1'], ['t2', 'คะแนนภาค 2'], ['att', 'เวลาเรียน'], ['health', 'สุขภาพ/ความเห็นครู'], ['rtw', 'อ่านคิดเขียน'], ['char', 'คุณลักษณะ'], ['comp', 'สมรรถนะ']]
  };

  // ---------- เริ่มแก้ไข ----------
  function rosterFromClass(c) {
    var mr = c.masterRoster && c.masterRoster();
    if (mr && mr.students.length) return M().copyRoster(mr.students); // ทะเบียนรายชื่อล่าสุดของโรงเรียน
    var p6 = c.pp6Record();
    if (p6 && p6.data) return M().copyRoster(p6.data.students);
    var recs = c.classRecords().filter(function (r) { return r.data; });
    if (recs.length) return M().copyRoster(recs[0].data.students);
    return [];
  }
  function schoolOf(c) {
    var p6 = c.pp6Record();
    if (p6 && p6.data && p6.data.meta.school) return p6.data.meta.school;
    var r = c.classRecords().filter(function (x) { return x.data && x.data.meta.school; })[0];
    return r ? (/^โรงเรียน/.test(r.data.meta.school) ? r.data.meta.school : 'โรงเรียน' + r.data.meta.school) : '';
  }
  function teacherOf(c) {
    var p6 = c.pp6Record();
    if (p6 && p6.data && p6.data.meta.teacher) return p6.data.meta.teacher;
    var mr = c.masterRoster && c.masterRoster();
    return mr && mr.teachers.length ? 'ครู' + mr.teachers[0] : '';
  }

  // ---------- ฉบับร่างในเบราว์เซอร์: กรอกแล้วจำไว้ตลอด (เผลอปิด/รีเฟรช ข้อมูลยังอยู่) — ยังไม่บันทึกเข้าระบบจนกว่าจะกด "บันทึกในระบบ" ----------
  var DRAFT = 'pp5-draft:';
  function targetOf(e) { return e.oldKey || [e.cls.year, e.cls.level, e.cls.room, e.kind, e.slot || ''].join('|'); }
  function draftGet(t) { try { var v = localStorage.getItem(DRAFT + t); return v ? JSON.parse(v) : null; } catch (er) { return null; } }
  function draftDel(t) { try { localStorage.removeItem(DRAFT + t); } catch (er) {} }
  function draftList() {
    var out = [];
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(DRAFT) === 0) { try { var v = JSON.parse(localStorage.getItem(k)); if (v && v.data) out.push(v); } catch (e2) {} } } } catch (er) {}
    return out.sort(function (a, b) { return b.at - a.at; });
  }
  var draftTimer = null;
  function draftSave() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(function () {
      if (!ed || !ed.dirty) return;
      var v = { t: targetOf(ed), kind: ed.kind, slot: ed.slot, intent: ed.intent, cls: ed.cls, oldKey: ed.oldKey, section: ed.section, at: Date.now(),
        title: ed.kind === 'pp5' ? ((ed.data.meta.code || '') + ' ' + (ed.data.meta.subject || '')).trim() : 'ปพ.6', data: ed.data };
      try { localStorage.setItem(DRAFT + v.t, JSON.stringify(v)); }
      catch (er) {   // ที่เก็บเต็ม: ลบร่างเก่าสุดแล้วลองใหม่
        var all = draftList(); if (all.length > 1) { draftDel(all[all.length - 1].t); try { localStorage.setItem(DRAFT + v.t, JSON.stringify(v)); } catch (e3) {} }
      }
      var b = document.getElementById('edDraft'); if (b) { b.hidden = false; b.textContent = '💾 จำไว้ในเครื่องแล้ว ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }); }
    }, 600);
  }
  window.addEventListener('beforeunload', function (e) { if (ed && ed.dirty) { draftSave(); e.preventDefault(); e.returnValue = ''; } });
  // ปพ.5 ใหม่ของห้อง/วิชา (รายชื่อจากทะเบียน · ตัวชี้วัดจากคลัง) — ใช้ทั้งตอนกรอกในระบบและนำเข้าคะแนนสอบ
  function newPP5Data(c, slot) {
    var cls = c.classInfo(), data, opt = { slot: slot };
      var tt = window.PP5Teachers ? PP5Teachers.forClass(cls.level, cls.room, opt.slot) : [];
      var base = { year: cls.year, level: cls.level, room: cls.room, school: window.PP5Teachers ? PP5Teachers.SCHOOL : schoolOf(c), teacher: tt[0] || teacherOf(c), students: rosterFromClass(c) };
      var core = c.coreSlot(opt.slot);
      var d = core && opt.slot !== 'cor' ? M().subjectDefaults(core.letter, core.tail, cls.level) : null;
      if (d) Object.assign(base, d, { subject: d.name, type: 'พื้นฐาน' });
      else if (opt.slot === 'cor') Object.assign(base, { code: 'ส1210' + cls.level, subject: 'การป้องกันการทุจริต', group: 'สังคมศึกษา ศาสนา และวัฒนธรรม', credit: 1, hours: 40, type: 'เพิ่มเติม' });
      else Object.assign(base, { code: '', subject: '', credit: 1, hours: 40, type: 'เพิ่มเติม' });
      // คลังจากไฟล์ต้นฉบับของโรงเรียน: ตัวชี้วัด มาตรฐาน รหัส ชั่วโมง คะแนนเต็ม ของชั้น/วิชานี้
      var lib = c.libSync ? c.libSync(cls.level, opt.slot) : (window.PP5Library ? PP5Library.get(cls.level, opt.slot) : null);
      if (lib) ['code', 'subject', 'type', 'group', 'hours', 'credit', 'maxCollect', 'maxFinal'].forEach(function (k) { if (lib[k] != null && lib[k] !== '') base[k] = lib[k]; });
      data = M().newPP5(base);
      if (lib) { data.indicators = lib.indicators; data.standards = lib.standards; data = M().fillPP5(data, true); }
      else if (window.PP5Library) {
        // ชั้นที่ยังไม่มีต้นฉบับ: ใช้มาตรฐานรายวิชาของวิชาเดียวกัน (มาตรฐานเหมือนกันทุกชั้น)
        var other = PP5Library.keys().filter(function (k) { return k.split('|')[1] === opt.slot; })[0];
        if (other) data.standards = PP5Library.get(other.split('|')[0], opt.slot).standards;
      }
    return data;
  }
  function open(opt, c) {
    ctx = c;
    var cls = c.classInfo(), data, oldKey = null;
    if (opt.key) {
      var rec = c.findRecord(opt.key);
      if (!rec || !rec.data) { c.toast('ไม่พบข้อมูลที่จะแก้ไข', 'err'); return; }
      data = clone(rec.data); oldKey = rec.key;
      if (opt.kind === 'pp5') data = M().fillPP5(data, false); else data = M().fillPP6(data, false);
    } else if (opt.kind === 'pp5') {
      data = newPP5Data(c, opt.slot);
    } else {
      var hr = teacherOf(c);
      if (window.PP5Teachers) hr = PP5Teachers.fullName(hr);
      data = M().newPP6({ year: cls.year, level: cls.level, room: cls.room, school: 'โรงเรียน' + (window.PP5Teachers ? PP5Teachers.SCHOOL : 'วัดทุ่งแฝก'), teacher: hr, students: rosterFromClass(c) });
    }
    ed = { kind: opt.kind, data: data, oldKey: oldKey, section: opt.section || 'info', dirty: false, intent: opt.intent || 'online', slot: opt.slot || null, cls: { year: cls.year, level: cls.level, room: cls.room } };
    // มีข้อมูลที่กรอกค้างไว้ (ยังไม่บันทึก) ของวิชา/ห้องนี้ → กรอกต่อจากเดิม
    var dr = draftGet(targetOf(ed));
    if (dr && dr.data) {
      var when = new Date(dr.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      if (opt.resume || confirm('พบข้อมูลที่กรอกค้างไว้เมื่อ ' + when + ' (ยังไม่ได้บันทึกเข้าระบบ)\n\nตกลง = กรอกต่อจากที่ค้างไว้\nยกเลิก = ทิ้งข้อมูลที่ค้าง แล้วเริ่มจากข้อมูลล่าสุดในระบบ')) {
        ed.data = dr.data; ed.dirty = true; ed.section = dr.section || ed.section; data = ed.data;
        c.toast('กรอกต่อจากข้อมูลที่ค้างไว้เมื่อ ' + when + ' · อย่าลืมกด "บันทึกในระบบ"', 'info');
      } else draftDel(targetOf(ed));
    }
    c.rerender();
    window.scrollTo({ top: 0 });
    // ปพ.5 ใหม่ที่ยังไม่มีตัวชี้วัด: ลองหาจากไฟล์ ปพ.5 ปีที่แล้วในโฟลเดอร์ต้นฉบับให้อัตโนมัติ
    if (opt.kind === 'pp5' && !data.indicators.length && c.libFor) {
      var mine = ed, lv = data.meta.level || cls.level, sl = opt.slot || (c.slotOf ? c.slotOf(data.meta) : null);
      c.libFor(lv, sl, data.meta.room || cls.room).then(function (lib) {
        if (!lib || ed !== mine || ed.data.indicators.length) return;
        ['code', 'subject', 'hours', 'credit', 'maxCollect', 'maxFinal'].forEach(function (k) { if (lib[k] != null && lib[k] !== '') ed.data.meta[k] = lib[k]; });
        ed.data.indicators = lib.indicators;
        if (lib.standards && lib.standards.length) ed.data.standards = lib.standards;
        recompute(); ed.dirty = true; c.rerender();
        c.toast('ใส่ตัวชี้วัด ' + lib.indicators.length + ' ตัว จาก' + lib.via, 'ok');
      }, function () {});
    }
  }
  function close(force) {
    if (!force && ed && ed.dirty && !confirm('ยังไม่ได้บันทึกการแก้ไข ต้องการปิดและทิ้งข้อมูลที่กรอกหรือไม่?\n(ถ้าจะกรอกต่อภายหลัง กด "ยกเลิก" แล้วกด "บันทึกในระบบ")')) return;
    if (ed) draftDel(targetOf(ed));
    ed = null;
    ctx.rerender();
  }
  function recompute() {
    if (ed.kind === 'pp5') M().fillPP5(ed.data, true); else M().fillPP6(ed.data, true);
  }
  function touch() { ed.dirty = true; ed.gen = (ed.gen || 0) + 1; var b = document.getElementById('edDirty'); if (b) b.hidden = false; draftSave(); scheduleAuto(); }
  // ---------- บันทึกอัตโนมัติ: แก้แล้ว ~1.5 นาที ระบบบันทึกขึ้น Google Drive ให้เอง (ไม่ต้องกดบันทึก) ----------
  var AUTO_MS = window.PP5_AUTO_MS || 90000, autoTimer = null, autoBusy = false;
  function autoStatus(t) { var b = document.getElementById('edDraft'); if (b) { b.hidden = false; b.textContent = t; } }
  function scheduleAuto() {
    if (autoTimer || !ctx || !ctx.store || !ctx.store() || !ed || ed.intent === 'excel') return;
    autoTimer = setTimeout(runAuto, AUTO_MS);
  }
  async function runAuto() {
    autoTimer = null;
    if (!ed || !ed.dirty || autoBusy) return;
    var d = cleaned();
    if (validate(d).length || overMax(d).length || !d.students.length) { autoStatus('⚠️ ยังบันทึกอัตโนมัติไม่ได้ (มีช่องที่ต้องแก้) · ข้อมูลจำไว้ในเครื่องแล้ว'); return; }
    var mine = ed, gen = ed.gen;
    autoBusy = true; autoStatus('☁️ กำลังบันทึกอัตโนมัติ...');
    try {
      var t0 = targetOf(mine);
      var rec = await ctx.saveEdited(mine.kind, d, mine.oldKey, { auto: true });
      mine.oldKey = rec.key;
      if (mine.gen === gen) { mine.dirty = false; clearTimeout(draftTimer); draftDel(t0); draftDel(targetOf({ oldKey: rec.key })); }
      if (ed === mine) {
        var dd = document.getElementById('edDirty'); if (dd) dd.hidden = !mine.dirty;
        autoStatus('☁️ บันทึกอัตโนมัติแล้ว ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }));
      }
    } catch (e) {
      console.warn('autosave', e);
      if (ed === mine) autoStatus('⚠️ บันทึกอัตโนมัติไม่สำเร็จ — ข้อมูลยังจำไว้ในเครื่อง กด "บันทึกในระบบ" อีกครั้ง');
    } finally { autoBusy = false; if (ed && ed.dirty) scheduleAuto(); }
  }

  // ---------- หน้าจอ ----------
  function render(view, c) {
    ctx = c;
    var d = ed.data, m = d.meta, isP5 = ed.kind === 'pp5';
    var title = isP5 ? 'ปพ.5 ' + (m.code || 'วิชาใหม่') + ' ' + (m.subject || '') : 'ปพ.6 ' + (m.className || '');
    var h = '<div class="ed-bar card"><div class="ed-t"><b>' + esc(title) + '</b><span>' + esc((m.levelName || '') + '/' + m.room + ' · ปีการศึกษา ' + m.year) +
      '</span></div><span class="ed-dirty" id="edDirty"' + (ed.dirty ? '' : ' hidden') + '>⚠️ ยังไม่ได้บันทึก</span><span class="ed-draft" id="edDraft" hidden></span>' +
      '<div class="ed-acts"><button class="btn pri" data-ed="save" title="เก็บคะแนนที่กรอกเข้าระบบ (และอัปเดตไฟล์ Excel ของวิชานี้)">✏️ บันทึกในระบบ</button>' +
      '<button class="btn xl" data-ed="excel" title="โหลดไฟล์ Excel รูปแบบต้นฉบับที่มีข้อมูลที่กรอกแล้ว"><span class="xl-ic" aria-hidden="true">X</span>ดาวน์โหลด Excel (รูปแบบต้นฉบับ)</button>' +
      (ctx.uploadInto ? '<button class="btn up-tb" data-ed="upload" title="ส่งไฟล์ Excel ที่กรอกในคอมเข้าระบบ ใช้แทนข้อมูลของวิชานี้">⇪ อัปโหลดไฟล์ Excel</button>' : '') +
      '<button class="btn" data-ed="close">✖ ปิด</button></div></div>';
    h += '<p class="ed-help">✏️ <b>บันทึกในระบบ</b> = เก็บคะแนนที่กรอก (ระบบเขียนลงไฟล์ Excel ของวิชานี้ให้ด้วย) · <b>ดาวน์โหลด Excel</b> = โหลดไฟล์ไปพิมพ์หรือกรอกต่อในคอม<br>🖱️ <b>ลากเมาส์คลุมหลายช่อง</b> แล้วพิมพ์ค่า + Enter (หรือกดปุ่มที่แถบด้านล่าง) = ใส่ทุกช่องที่เลือก · Delete = ล้าง</p>';
    if (ed.intent === 'excel') h += '<p class="note">ตรวจข้อมูล' + (isP5 ? 'วิชา รายชื่อ และตัวชี้วัด' : 'ห้อง รายชื่อ และรายวิชา') + ' แล้วกด <b>ดาวน์โหลด Excel</b> เพื่อนำไปกรอกในคอมพิวเตอร์ กรอกเสร็จแล้วอัปโหลดไฟล์กลับเข้าระบบได้เลย</p>';
    var cp = M().completeness ? M().completeness(ed.kind, d) : { bySec: {} };
    h += '<nav class="ed-steps" aria-label="ขั้นตอนการกรอก">' + SECTIONS[ed.kind].map(function (s, i) {
      var miss = cp.bySec[s[0]] || 0;
      return '<button data-sec="' + s[0] + '" class="' + (ed.section === s[0] ? 'on' : '') + (miss ? ' miss' : '') + '"' + (miss ? ' title="ยังไม่ได้กรอก ' + miss + ' ช่อง"' : '') + '><i>' + (i + 1) + '</i>' + s[1] + (miss ? '<em class="st-miss">' + miss + '</em>' : '') + '</button>';
    }).join('') + '</nav>';
    if (cp.total) {
      var pct = Math.round((cp.total - cp.missing) / cp.total * 100);
      var left = SECTIONS[ed.kind].filter(function (x) { return cp.bySec[x[0]]; }).map(function (x) { return x[1] + ' (' + cp.bySec[x[0]] + ')'; });
      h += '<div class="ed-prog' + (pct >= 100 ? ' done' : '') + '"><div class="ep-t"><b>' + (pct >= 100 ? '✅ กรอกครบแล้ว' : 'กรอกแล้ว ' + pct + '%') + '</b>' +
        (left.length ? '<span>เหลือ: ' + esc(left.join(' · ')) + '</span>' : '<span>ภาค ' + cp.term + (cp.term < 2 ? ' (ภาค 2 จะนับตั้งแต่ 1 ก.พ.)' : '') + '</span>') +
        '</div><div class="ep-bar"><i style="width:' + pct + '%"></i></div>' + (left.length ? '<button class="btn pri" data-ed="gomiss">➡ ไปช่องที่ยังไม่กรอก</button>' : '') + '</div>';
    }
    if (isDataSection()) {
      var md = edMode();
      h += '<div class="ed-mode" role="group" aria-label="รูปแบบการกรอก"><span>รูปแบบการกรอก</span>' +
        '<button data-ed="mode" data-m="quick" class="' + (md === 'quick' ? 'on' : '') + '">✍️ กรอกทีละช่อง <small>เหมาะกับมือถือ</small></button>' +
        '<button data-ed="mode" data-m="table" class="' + (md === 'table' ? 'on' : '') + '">📊 ตาราง <small>เหมาะกับคอม</small></button></div>';
    }
    h += '<div id="edBody"></div>';
    view.innerHTML = h;
    var body = document.getElementById('edBody');
    (isP5 ? P5 : P6)[ed.section](body);
    view.onclick = onClick;
    view.onchange = onFormChange;
  }

  function onClick(e) {
    var s = e.target.closest('[data-sec]');
    if (s) { ed.section = s.dataset.sec; ctx.rerender(); return; }
    var b = e.target.closest('[data-ed]');
    if (!b) return;
    var a = b.dataset.ed;
    if (a === 'close') close();
    else if (a === 'save') save();
    else if (a === 'excel') downloadExcel();
    else if (ACTIONS[a]) { ACTIONS[a](b); }
  }
  function onFormChange(e) {
    var t = e.target, path = t.dataset.f;
    if (!path) return;
    var v = t.type === 'number' ? (t.value === '' ? null : parseFloat(t.value)) : t.value;
    var obj = ed.data, parts = path.split('.');
    for (var i = 0; i < parts.length - 1; i++) obj = obj[parts[i]] = obj[parts[i]] || {};
    obj[parts[parts.length - 1]] = v;
    if (FORM_HOOK[path]) FORM_HOOK[path](v);
    recompute(); touch();
  }
  var FORM_HOOK = {
    'meta.hours': function (v) { if (v != null) { ed.data.hours.t1 = Math.round(v / 2); ed.data.hours.t2 = v - Math.round(v / 2); } },
    'meta.school': function (v) {
      var sg = ed.data.meta.signers;
      if (sg) { if (sg.deputy && /^รองผู้อำนวยการ/.test(sg.deputy.position)) sg.deputy.position = 'รองผู้อำนวยการ' + v; if (sg.director && /^ผู้อำนวยการ/.test(sg.director.position)) sg.director.position = 'ผู้อำนวยการ' + v; }
    },
    'activityHours.guidance': function () { setTimeout(function () { ctx.rerender(); }, 0); },
    'activityHours.scout': function () { setTimeout(function () { ctx.rerender(); }, 0); },
    'activityHours.club': function () { setTimeout(function () { ctx.rerender(); }, 0); },
    'activityHours.social': function () { setTimeout(function () { ctx.rerender(); }, 0); },
    'hours.t1': function () { setTimeout(function () { ctx.rerender(); }, 0); },
    'hours.t2': function () { setTimeout(function () { ctx.rerender(); }, 0); },
    'meta.teacher': function (v) { if (ed.data.meta.signers) ed.data.meta.signers.teacher = { name: v, position: 'ครูประจำชั้น' }; }
  };

  function teacherList() {
    var cls = ctx.classInfo(), names = (window.PP5Teachers ? PP5Teachers.list : []).slice();
    var mr = ctx.masterRoster && ctx.masterRoster();
    if (mr) mr.teachers.forEach(function (t) { var f = window.PP5Teachers ? PP5Teachers.fullName(t) : t; if (names.indexOf(f) < 0) names.push(f); });
    void cls;
    return '<datalist id="edTeachers">' + names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
  }
  function field(label, path, value, type, extra) {
    return '<label class="ed-f"><span>' + esc(label) + '</span><input data-f="' + path + '" type="' + (type || 'text') + '" value="' + esc(value == null ? '' : value) + '"' + (extra || '') + '></label>';
  }
  function selectField(label, path, value, options) {
    return '<label class="ed-f"><span>' + esc(label) + '</span><select data-f="' + path + '">' + options.map(function (o) { return '<option' + (String(o) === String(value) ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>';
  }
  // โหมดกรอก: "quick" = กรอกทีละช่อง (มือถือ) / "table" = ตาราง (คอมพิวเตอร์)
  function edMode() {
    var m = null; try { m = localStorage.getItem('pp5-edmode'); } catch (e) {}
    return m || (window.innerWidth < 800 ? 'quick' : 'table');
  }
  function isDataSection() { return ['info', 'roster', 'ind', 'subj'].indexOf(ed.section) < 0; }
  function grid(el, opt) {
    opt.onChange = opt.onChange || function () { recompute(); touch(); };
    opt.onOver = function (c, v) { ctx.toast('⚠️ ' + (c.group ? c.group + ' · ' : '') + c.label + ': คะแนนเต็ม ' + c.max + ' แต่กรอก ' + v + ' — กรุณาแก้ (บันทึกไม่ได้จนกว่าจะแก้)', 'err'); };
    if (opt.rowLabel === studentLabel && window.PP5Quick && edMode() === 'quick') return new window.PP5Quick(el, opt);
    opt.onFill = function (n, v) { ctx.toast((v === '' ? 'ล้างแล้ว ' : 'ใส่ค่าแล้ว ') + n + ' ช่อง', 'ok'); };
    opt.onPaste = function (n) { ctx.toast('วางข้อมูลแล้ว ' + n + ' ช่อง', 'ok'); recompute(); touch(); grid(el, opt); };
    return new window.PP5Grid(el, opt);
  }
  function tools(html) { return '<div class="ed-tools">' + html + '</div>'; }
  function hint(t) { return '<p class="sub" style="margin:4px 0 10px">' + t + '</p>'; }

  // ---------- นักเรียน (ใช้ร่วมกัน) ----------
  function rosterSection(el) {
    var d = ed.data;
    el.innerHTML = tools('<button class="btn" data-ed="addStu" data-n="1">+ เพิ่ม 1 คน</button><button class="btn" data-ed="addStu" data-n="10">+ เพิ่ม 10 คน</button>' +
      '<button class="btn danger" data-ed="delStu">ลบคนสุดท้าย</button><button class="btn" data-ed="pullRoster">' + (ctx.masterRoster && ctx.masterRoster() ? 'ใช้รายชื่อจากทะเบียน (ข้อมูล ' + esc(ctx.masterRoster().date) + ')' : 'ดึงรายชื่อจากไฟล์อื่นของห้องนี้') + '</button>') +
      hint('เลขประจำตัวนักเรียนใช้ค้นหาผลในหน้าประกาศผล · เลขบัตรประชาชน 4 ตัวท้ายใช้ยืนยันตัวตนผู้ปกครอง (ถ้าเปิดใช้) · คัดลอกหลายแถวจาก Excel มาวางได้' +
        (ed.kind === 'pp6' ? '<br>➕ <b>นักเรียนที่ย้ายมาจากโรงเรียนอื่น</b>: กด "+ เพิ่ม 1 คน" ใส่เลขประจำตัวและชื่อ แล้วกรอกคะแนนจากโรงเรียนเดิมที่ขั้น "คะแนนภาค 1 / ภาค 2" และส่วนอื่น ๆ (เวลาเรียน คุณลักษณะ ฯลฯ) · ตั้งสถานะเป็น "ย้ายเข้า" ได้' : '')) + '<div class="ed-g"></div>';
    grid(el.querySelector('.ed-g'), {
      corner: 'เลขที่', rows: d.students,
      cols: [
        { key: 'id', label: 'เลขประจำตัว', type: 'text', w: 96 },
        { key: 'nid4', label: 'บัตร ปชช.', sub: '4 ตัวท้าย', type: 'text', w: 74, set: function (s, v) { s.nid4 = String(v).replace(/\D/g, '').slice(-4); } },
        { key: 'prefix', label: 'คำนำหน้า', type: 'select', options: PREFIX, free: true, w: 92 },
        { key: 'first', label: 'ชื่อ', type: 'text', w: 120 },
        { key: 'last', label: 'นามสกุล', type: 'text', w: 130 },
        { key: 'sex', label: 'เพศ', type: 'select', options: SEX, w: 60 },
        { key: 'status', label: 'สถานะ', type: 'select', options: STATUS, free: true, w: 90 }
      ],
      onChange: function (s) { s.name = M().fullName(s); if (!s.sex && /^(เด็กชาย|นาย)$/.test(s.prefix)) s.sex = 'ชาย'; if (!s.sex && /^(เด็กหญิง|นางสาว|นาง)$/.test(s.prefix)) s.sex = 'หญิง'; touch(); }
    });
  }
  function newStudentFor(no) {
    var s = M().blankStudent(no);
    if (ed.kind === 'pp5') Object.assign(s, { scores: {}, levels: {}, result: { final: null, rms: '' }, attendance: { t1: {}, t2: {}, year: {} }, characteristics: { items: {} }, rtw: { t1: {}, t2: {} } });
    else Object.assign(s, { t1: {}, t2: {}, attendance: { t1: {}, t2: {}, year: {} }, health: { t1: {}, t2: {}, behavior: '' }, rtw: { scores: [], total: null, result: '' }, characteristics: { items: [], summary: '' }, competencies: ed.data.competencyGroups.map(function (g) { return g.items.map(function () { return ''; }); }), activities: { clubName: '', guidance: '', scout: '', club: '', social: '' } });
    return s;
  }
  // ---------- ใส่ค่าทีเดียว: "ทั้งแถว" (รายคน) และ "ทุกคน ทุกข้อ" ----------
  var LV = { 'ดีเยี่ยม': 3, 'ดี': 2, 'ผ่าน': 1, 'ไม่ผ่าน': 0 };
  var PCT = { 'ดีเยี่ยม': 0.9, 'ดี': 0.75, 'ผ่าน': 0.6, 'ไม่ผ่าน': 0.4 };
  function rowFill(opts, apply) {
    ed.fillApply = apply; ed.fillOpts = opts;
    return { label: '⚡ ทั้งแถว', sub: 'ทุกข้อของคนนี้', type: 'select', options: [{ v: '', t: '—' }].concat(opts.map(function (o) { return { v: o, t: o }; })),
      w: 96, rerender: true, cls: 'g-rowfill', get: function () { return ''; }, set: function (st, v) { if (v) apply(st, v); } };
  }
  function fillAllTools() {
    return tools('<b>ใส่ทุกคน ทุกข้อ:</b> ' + ed.fillOpts.map(function (o) { return '<button class="btn" data-ed="fillAll" data-v="' + esc(o) + '">' + esc(o) + '</button>'; }).join('') +
      '<span class="sub" style="margin:0">หรือใช้ช่อง "⚡ ทั้งแถว" ใส่ทีละคน แล้วค่อยแก้เฉพาะข้อ</span>');
  }
  // ภาคเรียนที่กำลังกรอก: ตั้งแต่ 1 ก.พ. ของปีการศึกษานั้นเป็นภาค 2
  function needT(tm) { return tm <= (M().activeTerm ? M().activeTerm(ed.data.meta.year) : 1); }   // ช่องของภาคนี้ต้องกรอกแล้วหรือยัง
  function termNow(year) { var g = (+year || 0) - 543; return g > 0 && Date.now() >= new Date(g + 1, 1, 1).getTime() ? 2 : 1; }
  // ครูกรอกคะแนนเก็บเอง → เฉลี่ยลงตัวชี้วัดของภาคที่กำลังกรอก (ตามสัดส่วนคะแนนเต็มแต่ละตัว)
  function spreadCollect(st, C, term) {
    var d = ed.data, inds = (d.indicators || []).filter(function (i) { return i.max; }), mc = (d.maxima && d.maxima.collect) || 70;
    var T = inds.filter(function (i) { return (i.term || 1) === term; });
    if (!T.length || !mc) return;
    var tMax = T.reduce(function (a, i) { return a + i.max; }, 0), all = inds.reduce(function (a, i) { return a + i.max; }, 0);
    // ใช้สูตรเดียวกับระบบ: คะแนนเก็บ = ตัวชี้วัดที่ได้ ÷ เต็มรวม × คะแนนเก็บเต็ม → ตัวชี้วัดที่ต้องได้ = คะแนนเก็บ ÷ คะแนนเก็บเต็ม × เต็มรวม
    var other = inds.filter(function (i) { return T.indexOf(i) < 0; }).reduce(function (a, i) { var v = st.scores[i.idx]; return a + (typeof v === 'number' ? v : 0); }, 0);
    var want = C / mc * all - other, target = Math.round(Math.max(0, Math.min(tMax, want)));
    var res = { clamped: want > tMax + 0.5 || want < -0.5, maxC: Math.round((tMax + other) / all * mc), minC: Math.round(other / all * mc) };
    var raw = T.map(function (i) { return target * i.max / tMax; }), fl = raw.map(Math.floor), rem = target - fl.reduce(function (a, v) { return a + v; }, 0);
    raw.map(function (v, k) { return { k: k, f: v - fl[k] }; }).sort(function (a, b) { return b.f - a.f; }).forEach(function (x) { if (rem > 0 && fl[x.k] < T[x.k].max) { fl[x.k]++; rem--; } });
    T.forEach(function (i, k) { st.scores[i.idx] = fl[k]; });
    return res;
  }
  var ACTIONS = {
    // อัปโหลดไฟล์ Excel ของวิชา/ห้องนี้ (ใช้แทนข้อมูลเดิม) แล้วเปิดหน้ากรอกใหม่ด้วยข้อมูลจากไฟล์
    upload: function () {
      if (ed.dirty && !confirm('มีข้อมูลที่กรอกแต่ยังไม่ได้บันทึก\nถ้าอัปโหลดไฟล์ ข้อมูลในไฟล์จะใช้แทนข้อมูลที่กรอกไว้\n\nกด ตกลง = เลือกไฟล์ที่จะอัปโหลด\nกด ยกเลิก = กลับไปกรอกต่อ (แล้วกด "บันทึกในระบบ" ก่อน)')) return;
      var slot = ed.kind === 'pp6' ? 'pp6' : (ed.slot || (ctx.slotOf ? ctx.slotOf(ed.data.meta) : null));
      ctx.uploadInto(ed.kind, slot, ed.cls);
    },
    // ไปขั้นแรกที่ยังกรอกไม่ครบ แล้วเลือกช่องว่างช่องแรก
    gomiss: function () {
      var cp = M().completeness(ed.kind, ed.data), sec = SECTIONS[ed.kind].filter(function (x) { return cp.bySec[x[0]]; })[0];
      if (!sec) { ctx.toast('กรอกครบแล้ว', 'ok'); return; }
      ed.section = sec[0]; ctx.rerender();
      setTimeout(function () {
        var c = document.querySelector('#edBody td.g-req input, #edBody td.g-req select, #edBody .g-req input');
        if (c) { c.scrollIntoView({ block: 'center', inline: 'center' }); try { c.focus({ preventScroll: true }); } catch (e) { c.focus(); } if (c.select) c.select(); }
      }, 80);
    },
    // ตัวชี้วัด: ใส่คะแนนเต็มให้ทุกคน (เฉพาะช่องที่ยังว่าง) ของภาคที่เลือก แล้วค่อยแก้คนที่ไม่เต็ม
    fullAll: function (b) {
      var tm = +b.dataset.t, n = 0, inds = (ed.data.indicators || []).filter(function (i) { return (i.term || 1) === tm && i.max != null; });
      if (!inds.length) { ctx.toast('ภาค ' + tm + ' ยังไม่มีตัวชี้วัด', 'info'); return; }
      if (!confirm('ใส่คะแนนเต็มให้ทุกคน ในตัวชี้วัดภาค ' + tm + ' (' + inds.length + ' ตัว) เฉพาะช่องที่ยังว่าง?\nช่องที่กรอกไว้แล้วไม่เปลี่ยน · แล้วค่อยแก้เฉพาะคนที่ไม่ได้เต็ม')) return;
      ed.data.students.forEach(function (st) {
        if (!(st.first || st.name)) return;
        inds.forEach(function (i) { var v = st.scores[i.idx]; if (v == null || v === '') { st.scores[i.idx] = i.max; n++; } });
        if (st.result) st.result.collectManual = false;
      });
      recompute(); touch(); ctx.rerender(); ctx.toast('ใส่คะแนนเต็มแล้ว ' + n + ' ช่อง · แก้เฉพาะคนที่ไม่ได้เต็มได้เลย', 'ok');
    },
    fillAll: function (b) {
      var v = b.dataset.v;
      if (!ed.fillApply || !confirm('ใส่ "' + v + '" ให้นักเรียนทุกคน ทุกข้อ? (ทับค่าเดิม)')) return;
      ed.data.students.forEach(function (st) { ed.fillApply(st, v); });
      recompute(); touch(); ctx.rerender();
      ctx.toast('ใส่ "' + v + '" ให้ทุกคนแล้ว · แก้เฉพาะคนได้ในตาราง', 'ok');
    },
    addStu: function (b) {
      var n = +b.dataset.n, st = ed.data.students;
      for (var i = 0; i < n; i++) st.push(newStudentFor(st.length + 1));
      recompute(); touch(); ctx.rerender();
    },
    delStu: function () {
      var st = ed.data.students, last = st[st.length - 1];
      if (!last) return;
      if ((last.first || last.id) && !confirm('ลบ ' + (last.name || 'นักเรียนคนสุดท้าย') + ' และคะแนนของคนนี้?')) return;
      st.pop(); touch(); ctx.rerender();
    },
    pullRoster: function () {
      var src = rosterFromClass(ctx);
      if (!src.length) { ctx.toast('ยังไม่มีทะเบียนรายชื่อหรือไฟล์อื่นของห้องนี้ให้ดึงรายชื่อ', 'info'); return; }
      if (!confirm('นำรายชื่อ ' + src.length + ' คนมาใช้? (คะแนนที่กรอกไว้จะจับคู่ตามเลขประจำตัว)')) return;
      var old = {}; ed.data.students.forEach(function (s) { old[s.id || norm(s.name)] = s; });
      ed.data.students = src.map(function (r, i) {
        var o = old[r.id || norm(r.name)] || newStudentFor(i + 1);
        return Object.assign(o, r, { no: i + 1 });
      });
      recompute(); touch(); ctx.rerender();
    },
    mode: function (b) { try { localStorage.setItem('pp5-edmode', b.dataset.m); } catch (e) {} ctx.rerender(); },
    pullInd: async function () {
      var m = ed.data.meta;
      if (!ctx.libFor) return;
      ctx.setBusy('กำลังหาตัวชี้วัด ' + (m.levelName || '') + ' ' + (m.subject || '') + '...');
      var lib = null;
      try { lib = await ctx.libFor(m.level, ctx.slotOf(m), m.room); } catch (e) { console.warn(e); } finally { ctx.setBusy(''); }
      if (!lib || !lib.indicators || !lib.indicators.length) {
        ctx.toast('ยังไม่พบตัวชี้วัดของ ' + (m.levelName || '') + ' วิชา' + (m.subject || '') + ' ในคลังและโฟลเดอร์ต้นฉบับ — ใส่ไฟล์ ปพ.5 ของวิชานี้ในโฟลเดอร์ต้นฉบับ หรืออัปโหลดเข้าระบบสัก 1 ไฟล์ ระบบจะจำไว้ให้ทุกห้อง', 'err');
        return;
      }
      if (ed.data.indicators.length && !confirm('แทนที่ตัวชี้วัดเดิม ' + ed.data.indicators.length + ' ตัว ด้วย ' + lib.indicators.length + ' ตัวจาก ' + lib.via + '?\n(คะแนนที่กรอกไว้จะจับคู่ตามลำดับตัวชี้วัด)')) return;
      ed.data.indicators = lib.indicators;
      if (lib.standards && lib.standards.length) ed.data.standards = lib.standards;
      recompute(); touch(); ctx.rerender();
      ctx.toast('ใส่ตัวชี้วัด ' + lib.indicators.length + ' ตัว จาก' + lib.via, 'ok');
    },
    addInd: function (b) {
      var inds = ed.data.indicators, n = +b.dataset.n;
      for (var i = 0; i < n; i++) {
        var lastI = inds[inds.length - 1];
        inds.push({ idx: (lastI ? lastI.idx : 0) + 1, term: lastI ? lastI.term : 1, std: lastI ? lastI.std : '', code: '', text: '', max: lastI ? lastI.max : 10 });
      }
      recompute(); touch(); ctx.rerender();
    },
    delInd: function () {
      var inds = ed.data.indicators, x = inds[inds.length - 1];
      if (!x) return;
      var used = ed.data.students.some(function (s) { return s.scores[x.idx] != null; });
      if (used && !confirm('ตัวชี้วัดนี้มีคะแนนแล้ว ลบพร้อมคะแนน?')) return;
      inds.pop(); ed.data.students.forEach(function (s) { delete s.scores[x.idx]; delete s.levels[x.idx]; });
      recompute(); touch(); ctx.rerender();
    },
    addSubj: function () {
      ed.data.subjects.push({ code: '', name: '', credit: 1, hours: 40, basic: false });
      touch(); ctx.rerender();
    },
    delSubj: function () {
      var x = ed.data.subjects[ed.data.subjects.length - 1];
      if (!x || !confirm('ลบรายวิชา ' + (x.name || '') + ' และคะแนนของวิชานี้?')) return;
      ed.data.subjects.pop();
      ed.data.students.forEach(function (s) { delete s.t1[x.code]; delete s.t2[x.code]; });
      delete ed.data.indicatorTable[norm(x.name)];
      recompute(); touch(); ctx.rerender();
    },
    defSubj: function () {
      if (!confirm('ใช้รายวิชาพื้นฐานมาตรฐานของชั้นนี้แทนรายการปัจจุบัน?')) return;
      ed.data.subjects = M().defaultSubjects(ed.data.meta.level);
      ed.data.subjects.forEach(function (s) { if (s.basic && !ed.data.indicatorTable[norm(s.name)]) ed.data.indicatorTable[norm(s.name)] = { total: null, passed: null }; });
      recompute(); touch(); ctx.rerender();
    },
    fillHours: function () {
      var a = parseFloat(document.getElementById('edH1').value), b2 = parseFloat(document.getElementById('edH2').value);
      ed.data.students.forEach(function (s) {
        var at = s.attendance;
        if (isFinite(a)) { at.t1.total = a; if (at.t1.present == null) at.t1.present = a; }
        if (isFinite(b2)) { at.t2.total = b2; if (at.t2.present == null) at.t2.present = b2; }
      });
      recompute(); touch(); ctx.rerender();
    }
  };

  // ---------- ปพ.5 ----------
  var P5 = {
    info: function (el) {
      var m = ed.data.meta, d = ed.data;
      el.innerHTML = '<div class="card ed-form">' +
        field('รหัสวิชา', 'meta.code', m.code, 'text', ' placeholder="เช่น ค14101"') + field('ชื่อวิชา', 'meta.subject', m.subject) +
        field('กลุ่มสาระ', 'meta.group', m.group) + selectField('ประเภทวิชา', 'meta.type', m.type, ['พื้นฐาน', 'เพิ่มเติม']) +
        field('หน่วยกิต', 'meta.credit', m.credit, 'number', ' step="0.5" min="0"') + field('เวลาเรียนทั้งปี (ชม.)', 'meta.hours', m.hours, 'number') +
        field('เวลาเรียนภาค 1 (ชม.)', 'hours.t1', d.hours.t1, 'number') + field('เวลาเรียนภาค 2 (ชม.)', 'hours.t2', d.hours.t2, 'number') +
        field('คะแนนเก็บ (เต็ม)', 'meta.maxCollect', m.maxCollect, 'number') + field('คะแนนปลายภาค (เต็ม)', 'meta.maxFinal', m.maxFinal, 'number') +
        field('ครูผู้สอน (เลือกหรือพิมพ์ชื่อได้)', 'meta.teacher', m.teacher, 'text', ' list="edTeachers"') + field('โรงเรียน', 'meta.school', m.school) + teacherList() + '</div>';
    },
    roster: rosterSection,
    ind: function (el) {
      var none = !ed.data.indicators.length;
      el.innerHTML = (none ? '<div class="ed-empty-ind"><b>ยังไม่มีตัวชี้วัด</b> กดปุ่มด้านล่าง ระบบจะดึงตัวชี้วัดของ ' + esc(ed.data.meta.levelName || '') + ' วิชา' + esc(ed.data.meta.subject || '') + ' จากคลัง/ไฟล์ ปพ.5 ปีที่แล้วในโฟลเดอร์ต้นฉบับให้</div>' : '') +
        tools('<button class="btn ' + (none ? 'pri' : '') + '" data-ed="pullInd">📥 ดึงตัวชี้วัด (ปพ.5 ปีที่แล้ว)</button><button class="btn" data-ed="addInd" data-n="1">+ เพิ่ม 1 ตัวชี้วัด</button><button class="btn" data-ed="addInd" data-n="5">+ เพิ่ม 5</button><button class="btn danger" data-ed="delInd">ลบตัวสุดท้าย</button>') +
        hint('กำหนดตัวชี้วัดและคะแนนเต็มของแต่ละตัว คะแนนเก็บจะคิดเป็นสัดส่วนจากผลรวมคะแนนเต็ม') + '<div class="ed-g"></div>';
      grid(el.querySelector('.ed-g'), {
        corner: 'ลำดับ', rows: ed.data.indicators, rowLabel: function (x) { return x.idx; },
        cols: [
          { key: 'term', label: 'ภาคเรียน', type: 'select', options: [{ v: 1, t: '1' }, { v: 2, t: '2' }], w: 70, set: function (x, v) { x.term = +v; } },
          { key: 'std', label: 'มาตรฐาน', type: 'text', w: 80 },
          { key: 'code', label: 'ตัวชี้วัด', type: 'text', w: 80 },
          { key: 'text', label: 'คำอธิบาย', type: 'text', w: 380 },
          { key: 'max', label: 'คะแนนเต็ม', type: 'num', w: 70, min: 0 }
        ]
      });
    },
    scores: function (el) {
      var d = ed.data, inds = d.indicators, mx = d.maxima;
      if (!inds.length) { el.innerHTML = '<div class="card empty-state"><b>ยังไม่มีตัวชี้วัด</b>เพิ่มตัวชี้วัดในแท็บ "ตัวชี้วัด" ก่อน</div>'; return; }
      var tn = ed.distTerm || termNow(d.meta.year);
      el.innerHTML = tools('ถ้ากรอกช่อง <b>"คะแนนเก็บ"</b> เอง ระบบจะเฉลี่ยลงตัวชี้วัดของ <select id="edDistTerm" class="ed-mini">' +
        [0, 1, 2].map(function (t) { return '<option value="' + t + '"' + ((ed.distTerm || 0) === t ? ' selected' : '') + '>' + (t ? 'ภาคเรียนที่ ' + t : 'อัตโนมัติ (ตอนนี้ภาค ' + termNow(d.meta.year) + ')') + '</option>'; }).join('') + '</select>' +
        '<span class="sub" style="margin:0">ภาค 2 เริ่ม 1 ก.พ. ทุกปี</span>') +
        tools('<b>⚡ กรอกเร็ว:</b> <button class="btn" data-ed="fullAll" data-t="1">ทุกคนได้เต็ม · ภาค 1</button><button class="btn" data-ed="fullAll" data-t="2">ทุกคนได้เต็ม · ภาค 2</button>' +
          '<span class="sub" style="margin:0">ใส่เต็มเฉพาะช่องที่ยังว่าง แล้วค่อยแก้คนที่ไม่เต็ม · หรือใช้ช่อง "⚡ เต็มทั้งแถว" ทีละคน</span>') +
        hint('<b>สูตรคะแนนเก็บ = คะแนนตัวชี้วัดที่ได้ ÷ คะแนนเต็มรวมทุกตัวชี้วัด (' + (mx.indTotal || 0) + ') × ' + mx.collect + '</b> (ปัดเศษ) เช่น ได้ 80 จาก ' + (mx.indTotal || 100) + ' = ' + Math.round(80 / (mx.indTotal || 100) * mx.collect) + '/' + mx.collect + ' · ไม่ใช่นำคะแนนมาบวกกันตรง ๆ<br>กรอกคะแนนแต่ละตัวชี้วัด (ระบบคิดคะแนนเก็บให้) <b>หรือ</b> กรอกคะแนนเก็บเองแล้วระบบเฉลี่ยลงตัวชี้วัดภาค ' + tn + ' · ลบช่องคะแนนเก็บ = กลับไปคิดจากตัวชี้วัด · ช่องสีแดง = เกินคะแนนเต็ม') + '<div class="ed-g"></div>';
      var dt = el.querySelector('#edDistTerm'); if (dt) dt.onchange = function () { ed.distTerm = +dt.value || 0; ctx.rerender(); };
      var full = { label: '⚡ เต็มทั้งแถว', sub: 'ทุกตัวชี้วัดของคนนี้', type: 'select', w: 104, rerender: true, cls: 'g-rowfill',
        options: [{ v: '', t: '—' }, { v: 't1', t: 'เต็ม ภาค 1' }, { v: 't2', t: 'เต็ม ภาค 2' }, { v: 'all', t: 'เต็มทั้งปี' }], get: function () { return ''; },
        set: function (st, v) { if (!v) return; inds.forEach(function (i) { var t = i.term || 1; if (i.max != null && (v === 'all' || v === 't' + t)) st.scores[i.idx] = i.max; }); if (st.result) st.result.collectManual = false; } };
      var cols = [full].concat(inds.map(function (i) {
        return { label: i.code || ('#' + i.idx), sub: '/' + (i.max == null ? '?' : i.max), group: 'ภาคเรียนที่ ' + (i.term || 1), type: 'num', w: 54, max: i.max, min: 0, req: needT(i.term || 1),
          get: function (s) { return s.scores[i.idx]; }, set: function (s, v) { if (v == null) delete s.scores[i.idx]; else s.scores[i.idx] = v; if (s.result) s.result.collectManual = false; } };
      }));
      cols.push({ label: 'ปลายภาค', sub: '/' + mx.final, group: 'สรุป', type: 'num', w: 64, max: mx.final, min: 0, req: needT(2), get: function (s) { return s.result.final; }, set: function (s, v) { s.result.final = v; } });
      cols.push({ label: 'ร/มส', group: 'สรุป', type: 'select', options: ['', 'ร', 'มส'], w: 56, get: function (s) { return s.result.rms; }, set: function (s, v) { s.result.rms = v; } });
      cols.push({ label: 'รวมตัวชี้วัด', sub: '/' + (mx.indTotal || 0), group: 'สรุป', type: 'ro', w: 64, get: function (s) { return s.result.indTotal; } });
      cols.push({ label: 'คะแนนเก็บ', sub: '/' + mx.collect + ' (กรอกได้)', group: 'สรุป', type: 'num', w: 70, max: mx.collect, min: 0, rerender: true, live: true, cls: 'g-collect',
        get: function (s) { return s.result.collect; },
        set: function (s, v) {
          if (v == null) { s.result.collectManual = false; s.result.collect = null; return; }
          // เฉลี่ยลงตัวชี้วัดของภาคนี้ แล้วให้ระบบคิดคะแนนเก็บจากตัวชี้วัดตามสูตร (ตรงกันเสมอ)
          var sp = spreadCollect(s, v, tn);
          s.result.collectManual = false; s.result.collect = null;
          if (sp && sp.clamped) ctx.toast('ภาค ' + tn + ' กรอกคะแนนเก็บได้ ' + sp.minC + '–' + sp.maxC + ' คะแนน (คะแนนตัวชี้วัดของภาคอื่นคิดไว้แล้ว) · ระบบใส่ให้เต็มเท่าที่ได้', 'info');
        } });
      cols.push({ label: 'รวม', sub: '/' + mx.total, group: 'สรุป', type: 'ro', w: 54, cls: 'g-strong', get: function (s) { return s.result.total; } });
      cols.push({ label: 'เกรด', group: 'สรุป', type: 'ro', w: 50, cls: 'g-strong', get: function (s) { return s.result.rms || s.result.grade; } });
      grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
    },
    att: function (el) {
      var d = ed.data;
      // วันที่สอน → ระบบคิดชั่วโมงจากวันเปิด-ปิดภาคเรียนที่แอดมินตั้งไว้
      var TM = (ctx.terms && ctx.terms()) || {}, Y = TM[d.meta.year] || null, teach = d.meta.teach = d.meta.teach || {};
      var WDN = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'], thd = function (iso) { if (!iso) return '-'; var p = iso.split('-'); return +p[2] + ' ' + ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][+p[1] - 1] + ' ' + (+p[0] + 543); };
      var calc = function () {
        if (!Y) return;
        var h1 = M().teachHours(Y.t1, teach, Y.off), h2 = M().teachHours(Y.t2, teach, Y.off);
        if (h1) d.hours.t1 = h1.hours; if (h2) d.hours.t2 = h2.hours;
        d.schedule = { t1: Y.t1, t2: Y.t2, off: Y.off || [], days: teach };
      };
      var sch = Y ? [['t1', 'ภาค 1'], ['t2', 'ภาค 2']].map(function (t) { var r = M().teachHours(Y[t[0]], teach, Y.off); return '<span class="sch-t"><b>' + t[1] + '</b> ' + thd(Y[t[0]] && Y[t[0]].s) + ' – ' + thd(Y[t[0]] && Y[t[0]].e) + (r ? ' = <b>' + r.hours + ' ชม.</b> (' + r.days + ' วัน)' : '') + '</span>'; }).join(' · ')
        : '<span class="sub" style="margin:0">⚠️ แอดมินยังไม่ได้ตั้งวันเปิด-ปิดภาคเรียนปี ' + esc(d.meta.year) + ' (ระบบแอดมิน → การ์ด "วันเปิด-ปิดภาคเรียน") · กรอกชั่วโมงเต็มเองด้านล่างได้</span>';
      el.innerHTML = tools('<b>📅 วันที่สอน</b> ' + [1, 2, 3, 4, 5, 6].map(function (w) {
          return '<label class="wd' + (teach[w] ? ' on' : '') + '"><input type="checkbox" data-wd="' + w + '"' + (teach[w] ? ' checked' : '') + '>' + WDN[w] + (teach[w] ? ' <input type="number" min="1" max="8" class="ed-mini wdp" data-wdp="' + w + '" value="' + esc(teach[w]) + '" title="จำนวนคาบในวันนั้น"> คาบ' : '') + '</label>';
        }).join('') + '<div class="sch-line">' + sch + '</div>') +
        tools('<b>เวลาเรียนเต็ม</b> (ทุกคนเท่ากัน · คิดจากวันที่สอนให้อัตโนมัติ หรือแก้เอง): ภาค 1 <input data-f="hours.t1" type="number" class="ed-mini" value="' + esc(d.hours.t1 == null ? '' : d.hours.t1) + '"> ชม. · ภาค 2 <input data-f="hours.t2" type="number" class="ed-mini" value="' + esc(d.hours.t2 == null ? '' : d.hours.t2) + '"> ชม.') +
        hint('เลือกวันที่สอน ระบบคิดชั่วโมงเต็มให้ แล้วกรอกเฉพาะชั่วโมงที่ ป่วย / ลา / ขาด ของแต่ละคน · ช่องว่าง = ไม่ขาด (มาเรียนเต็ม)') + '<div class="ed-g"></div>';
      Array.prototype.forEach.call(el.querySelectorAll('[data-wd],[data-wdp]'), function (inp) {
        inp.onchange = function (e) {
          e.stopPropagation();
          var w = +(inp.dataset.wd || inp.dataset.wdp);
          if (inp.dataset.wd) { if (inp.checked) teach[w] = teach[w] || 1; else delete teach[w]; }
          else teach[w] = Math.max(1, Math.min(8, +inp.value || 1));
          calc(); recompute(); touch(); ctx.rerender();
        };
      });
      var cols = [];
      [['t1', 'ภาคเรียนที่ 1'], ['t2', 'ภาคเรียนที่ 2']].forEach(function (t) {
        [['sick', 'ป่วย'], ['leave', 'ลา'], ['absent', 'ขาด']].forEach(function (k) {
          cols.push({ label: k[1], group: t[1], type: 'num', w: 52, min: 0, get: function (s) { return s.attendance[t[0]][k[0]]; }, set: function (s, v) { s.attendance[t[0]][k[0]] = v; } });
        });
        cols.push({ label: 'มาเรียน', group: t[1], type: 'ro', w: 58, get: function (s) { return s.attendance[t[0]].present; } });
      });
      cols.push({ label: 'ร้อยละ', group: 'ทั้งปี', type: 'ro', w: 60, dec: 2, get: function (s) { return s.attendance.year.pct; } });
      cols.push({ label: 'ผล', group: 'ทั้งปี', type: 'ro', w: 64, get: function (s) { return s.attendance.result; } });
      grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
    },
    char: function (el) {
      var d = ed.data;
      var rf = rowFill(['ดีเยี่ยม', 'ดี', 'ผ่าน', 'ไม่ผ่าน'], function (st, v) { d.characteristicItems.forEach(function (it) { st.characteristics.items[it.no] = Math.min(LV[v], it.max == null ? 3 : it.max); }); });
      el.innerHTML = fillAllTools() + hint('ให้คะแนน 0-3 (3 = ดีเยี่ยม, 2 = ดี, 1 = ผ่าน, 0 = ไม่ผ่าน)') + '<div class="ed-g"></div>';
      var cols = [rf].concat(d.characteristicItems.map(function (it) {
        return { label: String(it.no), sub: it.name, group: 'คุณลักษณะอันพึงประสงค์ข้อที่', type: 'num', w: 64, max: it.max, min: 0, req: needT(2), get: function (s) { return s.characteristics.items[it.no]; }, set: function (s, v) { s.characteristics.items[it.no] = v; } };
      }));
      cols.push({ label: 'เฉลี่ย', group: 'ผล', type: 'ro', w: 54, dec: 2, get: function (s) { return s.characteristics.avg; } });
      cols.push({ label: 'ผลประเมิน', group: 'ผล', type: 'ro', w: 72, get: function (s) { return s.characteristics.text; } });
      grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
    },
    rtw: function (el) {
      var d = ed.data;
      var rf = rowFill(['ดีเยี่ยม', 'ดี', 'ผ่าน', 'ไม่ผ่าน'], function (st, v) { ['t1', 't2'].forEach(function (t) { ['read', 'think', 'write'].forEach(function (k) { st.rtw[t][k] = LV[v]; }); }); });
      el.innerHTML = fillAllTools() + hint('ให้คะแนน 0-3 แต่ละด้าน (3 = ดีเยี่ยม, 2 = ดี, 1 = ผ่าน, 0 = ไม่ผ่าน)') + '<div class="ed-g"></div>';
      var cols = [rf];
      [['t1', 'ภาคเรียนที่ 1'], ['t2', 'ภาคเรียนที่ 2']].forEach(function (t) {
        [['read', 'อ่าน'], ['think', 'คิด'], ['write', 'เขียน']].forEach(function (k) {
          cols.push({ label: k[1], group: t[1], type: 'num', w: 52, max: 3, min: 0, req: needT(t[0] === 't2' ? 2 : 1), get: function (s) { return s.rtw[t[0]][k[0]]; }, set: function (s, v) { s.rtw[t[0]][k[0]] = v; } });
        });
      });
      cols.push({ label: 'เฉลี่ย', group: 'ผล', type: 'ro', w: 54, dec: 2, get: function (s) { return s.rtw.avg; } });
      cols.push({ label: 'ผลประเมิน', group: 'ผล', type: 'ro', w: 72, get: function (s) { return s.rtw.text; } });
      grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
    },
    act: function (el) {
      var d = ed.data, AH = d.activityHours = d.activityHours || {};
      var A = [['guidance', 'แนะแนว', 40], ['scout', 'ลูกเสือ-เนตรนารี', 40], ['club', 'ชุมนุม', 30], ['social', 'เพื่อสังคมฯ', 10]];
      A.forEach(function (a) { if (AH[a[0]] == null) AH[a[0]] = a[2]; });
      d.students.forEach(function (st) { st.activities = st.activities || {}; st.activities.hours = st.activities.hours || {}; });
      var rf = rowFill(['ผ.', 'มผ.'], function (st, v) { A.forEach(function (a) { st.activities[a[0]] = v; st.activities.hours[a[0]] = v === 'ผ.' ? AH[a[0]] : 0; }); });
      el.innerHTML = tools('<b>ชั่วโมงเต็ม:</b> ' + A.map(function (a) { return a[1] + ' <input data-f="activityHours.' + a[0] + '" type="number" class="ed-mini" value="' + esc(AH[a[0]]) + '">'; }).join(' · ') + ' ชม.') + fillAllTools() +
        hint('<b>กรอกคนแรกคนเดียว คนอื่นจะเหมือนคนแรกอัตโนมัติ</b> แล้วค่อยแก้เฉพาะคนที่ต่างไป · กรอก "ชั่วโมงเข้าร่วม" ระบบประเมินให้ (ร้อยละ 80 ขึ้นไป = ผ.) หรือเลือก ผ./มผ. เอง · ชื่อชุมนุม/ชื่อกิจกรรมเพื่อสังคมฯ บันทึกลงไฟล์ Excel ด้วย') + '<div class="ed-g"></div>';
      var cols = [rf, { label: 'ชื่อชุมนุม', group: 'ชุมนุม', type: 'text', w: 120, req: needT(2), get: function (s) { return s.activities.clubName; }, set: function (s, v) { s.activities.clubName = v; } }];
      A.forEach(function (a) {
        if (a[0] === 'social') cols.push({ label: 'ชื่อกิจกรรม', group: a[1], type: 'text', w: 120, req: needT(2), get: function (s) { return s.activities.socialName; }, set: function (s, v) { s.activities.socialName = v; } });
        cols.push({ label: 'ชม.เข้าร่วม', sub: '/' + AH[a[0]], group: a[1], type: 'num', w: 64, min: 0, max: AH[a[0]], rerender: true, get: function (s) { return s.activities.hours[a[0]]; },
          set: function (s, v) { s.activities.hours[a[0]] = v; if (v != null && AH[a[0]]) s.activities[a[0]] = v / AH[a[0]] * 100 >= 80 ? 'ผ.' : 'มผ.'; } });
        cols.push({ label: 'ผล', group: a[1], type: 'select', options: ACT_OPT, fill: true, w: 70, req: needT(2), get: function (s) { return s.activities[a[0]]; }, set: function (s, v) { s.activities[a[0]] = v; } });
      });
      // กรอกคนแรก → คนอื่นเหมือนคนแรก (เฉพาะคนที่ยังว่าง หรือยังเหมือนค่าเดิมของคนแรก) · แก้รายคนได้ภายหลัง
      cols.slice(1).forEach(function (c) {
        var set0 = c.set;
        c.rerender = true;
        c.set = function (st, v) {
          if (st !== d.students[0]) return set0(st, v);
          var old = c.get(st);
          set0(st, v);
          d.students.slice(1).forEach(function (o) { var cur = c.get(o); if (cur == null || cur === '' || cur === old) set0(o, v); });
        };
      });
      grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
    }
  };

  // ---------- ปพ.6 ----------
  var P6 = {
    info: function (el) {
      var m = ed.data.meta, sg = m.signers || {};
      el.innerHTML = '<div class="card ed-form">' +
        '<label class="ed-f"><span>ชั้น</span><input value="' + esc(m.className) + '" disabled></label>' +
        field('ครูประจำชั้น (เลือกหรือพิมพ์ชื่อได้)', 'meta.teacher', m.teacher, 'text', ' list="edTeachers"') + teacherList() + field('โรงเรียน', 'meta.school', m.school, 'text', ' placeholder="เช่น โรงเรียนวัดทุ่งแฝก"') +
        field('รองผู้อำนวยการ (ชื่อ)', 'meta.signers.deputy.name', sg.deputy && sg.deputy.name) + field('ตำแหน่ง', 'meta.signers.deputy.position', sg.deputy && sg.deputy.position) +
        field('ผู้อำนวยการ (ชื่อ)', 'meta.signers.director.name', sg.director && sg.director.name) + field('ตำแหน่ง', 'meta.signers.director.position', sg.director && sg.director.position) +
        field('คะแนนเต็มต่อภาคเรียน', 'meta.termMax', m.termMax, 'number') +
        '<label class="ed-f wide"><span>สาเหตุที่ได้เลื่อนชั้น (แสดงในใบรายงาน)</span><input data-f="meta.reason" value="' + esc(m.reason || '') + '"></label></div>';
    },
    roster: rosterSection,
    subj: function (el) {
      var d = ed.data;
      el.innerHTML = tools('<button class="btn" data-ed="addSubj">+ เพิ่มรายวิชา</button><button class="btn danger" data-ed="delSubj">ลบวิชาสุดท้าย</button><button class="btn" data-ed="defSubj">ใช้รายวิชามาตรฐานของชั้นนี้</button>') +
        hint('จำนวนตัวชี้วัดใช้แสดงในใบรายงาน (ถ้าอัปโหลด ปพ.5 ของวิชานั้นไว้ ระบบจะใช้ผลจริงจาก ปพ.5 แทน)') + '<div class="ed-g"></div>';
      grid(el.querySelector('.ed-g'), {
        corner: 'ที่', rows: d.subjects,
        cols: [
          { key: 'code', label: 'รหัสวิชา', type: 'text', w: 90, set: function (s, v) {
            var old = s.code; s.code = v;
            if (old && old !== v) d.students.forEach(function (st) { ['t1', 't2'].forEach(function (t) { if (st[t][old] !== undefined) { st[t][v] = st[t][old]; delete st[t][old]; } }); });
          } },
          { key: 'name', label: 'ชื่อวิชา', type: 'text', w: 230, set: function (s, v) {
            var old = norm(s.name); s.name = v;
            if (d.indicatorTable[old]) { d.indicatorTable[norm(v)] = d.indicatorTable[old]; if (old !== norm(v)) delete d.indicatorTable[old]; }
          } },
          { key: 'credit', label: 'หน่วยกิต', type: 'num', w: 64, min: 0 },
          { key: 'hours', label: 'ชม./ปี', type: 'num', w: 64, min: 0 },
          { label: 'ประเภท', type: 'select', w: 90, options: [{ v: 'true', t: 'พื้นฐาน' }, { v: 'false', t: 'เพิ่มเติม' }], get: function (s) { return String(!!s.basic); }, set: function (s, v) {
            s.basic = v === 'true' || v === true;
            if (s.basic && !d.indicatorTable[norm(s.name)]) d.indicatorTable[norm(s.name)] = { total: null, passed: null };
          } },
          { label: 'ตัวชี้วัดทั้งหมด', type: 'num', w: 80, min: 0, get: function (s) { var x = d.indicatorTable[norm(s.name)]; return x ? x.total : null; }, set: function (s, v) { (d.indicatorTable[norm(s.name)] = d.indicatorTable[norm(s.name)] || {}).total = v; } },
          { label: 'ตัวชี้วัดที่ผ่าน', type: 'num', w: 80, min: 0, get: function (s) { var x = d.indicatorTable[norm(s.name)]; return x ? x.passed : null; }, set: function (s, v) { (d.indicatorTable[norm(s.name)] = d.indicatorTable[norm(s.name)] || {}).passed = v; } }
        ]
      });
    },
    t1: function (el) { termGrid(el, 't1'); },
    t2: function (el) { termGrid(el, 't2'); },
    att: function (el) {
      var d = ed.data;
      el.innerHTML = tools('ใส่เวลาเรียนให้ทุกคน: ภาค 1 <input id="edH1" type="number" class="ed-mini" placeholder="ชม."> ภาค 2 <input id="edH2" type="number" class="ed-mini" placeholder="ชม."> <button class="btn" data-ed="fillHours">ใช้กับทุกคน</button>') +
        hint('<b>เวลาเรียนเต็ม: กรอกที่คนแรกคนเดียว</b> ระบบใส่ให้ทุกคนเท่ากัน · แล้วกรอกชั่วโมงที่มาเรียนของแต่ละคน') + '<div class="ed-g"></div>';
      var cols = [];
      [['t1', 'ภาคเรียนที่ 1'], ['t2', 'ภาคเรียนที่ 2']].forEach(function (t) {
        cols.push({ label: 'เวลาเรียน', sub: 'เต็ม', group: t[1], type: 'num', w: 64, min: 0, rerender: true, req: needT(t[0] === 't2' ? 2 : 1), get: function (s) { return s.attendance[t[0]].total; },
          set: function (s, v) { if (s === d.students[0]) d.students.forEach(function (x) { x.attendance[t[0]].total = v; }); else s.attendance[t[0]].total = v; } });
        cols.push({ label: 'มาเรียน', group: t[1], type: 'num', w: 64, min: 0, req: needT(t[0] === 't2' ? 2 : 1), get: function (s) { return s.attendance[t[0]].present; }, set: function (s, v) { s.attendance[t[0]].present = v; } });
      });
      cols.push({ label: 'ร้อยละ', group: 'ทั้งปี', type: 'ro', w: 64, dec: 2, get: function (s) { return s.attendance.year.pct; } });
      grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
    },
    health: function (el) {
      var d = ed.data;
      el.innerHTML = hint('น้ำหนัก (กก.) ส่วนสูง (ซม.) และความคิดเห็นของครูประจำชั้น (แสดงในใบรายงานหน้า 2)') + '<div class="ed-g"></div>';
      var cols = [];
      [['t1', 'ภาคเรียนที่ 1'], ['t2', 'ภาคเรียนที่ 2']].forEach(function (t) {
        cols.push({ label: 'น้ำหนัก', group: t[1], type: 'num', w: 60, req: needT(t[0] === 't2' ? 2 : 1), get: function (s) { return s.health[t[0]].w; }, set: function (s, v) { s.health[t[0]].w = v; } });
        cols.push({ label: 'ส่วนสูง', group: t[1], type: 'num', w: 60, req: needT(t[0] === 't2' ? 2 : 1), get: function (s) { return s.health[t[0]].h; }, set: function (s, v) { s.health[t[0]].h = v; } });
      });
      cols.push({ label: 'ความคิดเห็นของครู', type: 'text', w: 420, get: function (s) { return s.health.behavior; }, set: function (s, v) { s.health.behavior = v; } });
      grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
    },
    rtw: function (el) {
      var d = ed.data;
      var rf = rowFill(['ดีเยี่ยม', 'ดี', 'ผ่าน', 'ไม่ผ่าน'], function (st, v) { d.rtwItems.forEach(function (it, i) { st.rtw.scores[i] = Math.round((it.max || 0) * PCT[v]); }); });
      el.innerHTML = fillAllTools() + hint('ผลรวม 80+ = ดีเยี่ยม, 70+ = ดี, 50+ = ผ่าน · "ทั้งแถว" ใส่คะแนนให้ได้ผลตามที่เลือก (ดีเยี่ยม 90% · ดี 75% · ผ่าน 60%)') + '<div class="ed-g"></div>';
      var cols = [rf].concat(d.rtwItems.map(function (it, i) {
        return { label: it.short || it.name, sub: '/' + it.max, type: 'num', w: 80, max: it.max, min: 0, req: needT(2), get: function (s) { return s.rtw.scores[i]; }, set: function (s, v) { s.rtw.scores[i] = v; } };
      }));
      cols.push({ label: 'รวม', type: 'ro', w: 56, get: function (s) { return s.rtw.total; } });
      cols.push({ label: 'ผลประเมิน', type: 'ro', w: 76, get: function (s) { return s.rtw.result; } });
      grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
    },
    char: function (el) {
      var d = ed.data;
      var rf = rowFill(CHAR_OPT.filter(Boolean), function (st, v) { d.characteristicItems.forEach(function (n, i) { st.characteristics.items[i] = v; }); });
      el.innerHTML = fillAllTools() + hint('ใช้ช่อง "ทั้งคอลัมน์" (ข้อเดียวทุกคน) หรือ "⚡ ทั้งแถว" (ทุกข้อของคนนั้น) แล้วค่อยแก้เฉพาะช่อง · สรุป = ค่าที่พบบ่อยที่สุด') + '<div class="ed-g"></div>';
      var cols = [rf].concat(d.characteristicItems.map(function (n, i) {
        return { label: 'ข้อ ' + (i + 1), sub: n, type: 'select', options: CHAR_OPT, fill: true, w: 96, req: needT(2), get: function (s) { return s.characteristics.items[i] || ''; }, set: function (s, v) { s.characteristics.items[i] = v; } };
      }));
      cols.push({ label: 'สรุป', type: 'ro', w: 64, get: function (s) { return s.characteristics.summary; } });
      grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
    },
    comp: function (el) {
      var d = ed.data;
      var rf = rowFill(COMP_OPT.filter(Boolean), function (st, v) { d.competencyGroups.forEach(function (g, gi) { st.competencies[gi] = g.items.map(function () { return v; }); }); });
      el.innerHTML = fillAllTools() + hint('ใช้ช่อง "ทั้งคอลัมน์" (ข้อเดียวทุกคน) หรือ "⚡ ทั้งแถว" (ทุกข้อของคนนั้น)') + '<div class="ed-g"></div>';
      var cols = [rf];
      d.competencyGroups.forEach(function (g, gi) {
        g.items.forEach(function (it, ii) {
          cols.push({ label: it, group: g.name.replace('ความสามารถใน', ''), type: 'select', options: COMP_OPT, fill: true, w: 104, req: needT(2),
            get: function (s) { return (s.competencies[gi] || [])[ii] || ''; }, set: function (s, v) { s.competencies[gi] = s.competencies[gi] || []; s.competencies[gi][ii] = v; } });
        });
      });
      grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
    }
  };
  function termGrid(el, t) {
    var d = ed.data, max = d.meta.termMax || 50;
    el.innerHTML = hint('คะแนนเก็บ + คะแนนสอบ ของภาคเรียนนี้ รวมไม่เกิน ' + max + ' คะแนนต่อวิชา (สองภาครวม ' + (max * 2) + ')') + '<div class="ed-g"></div>';
    var cols = [];
    d.subjects.forEach(function (sub) {
      var get = function (s, k) { var x = s[t][sub.code]; return x ? x[k] : null; };
      var set = function (s, k, v) { var x = s[t][sub.code] = s[t][sub.code] || {}; x[k] = v; };
      cols.push({ label: 'เก็บ', group: sub.name || sub.code, type: 'num', w: 50, min: 0, max: max, req: needT(t === 't2' ? 2 : 1), get: function (s) { return get(s, 'collect'); }, set: function (s, v) { set(s, 'collect', v); } });
      cols.push({ label: 'สอบ', group: sub.name || sub.code, type: 'num', w: 50, min: 0, max: max, req: needT(t === 't2' ? 2 : 1), get: function (s) { return get(s, 'exam'); }, set: function (s, v) { set(s, 'exam', v); } });
      cols.push({ label: 'รวม', group: sub.name || sub.code, type: 'ro', w: 46, cls: 'g-strong', get: function (s) { return get(s, 'total'); } });
    });
    grid(el.querySelector('.ed-g'), { corner: 'นักเรียน', rows: d.students, rowLabel: studentLabel, cols: cols });
  }
  function studentLabel(s) { return '<span class="g-name">' + s.no + '. ' + esc(s.first ? M().fullName(s) : '(ยังไม่มีชื่อ)') + '</span>'; }

  // ---------- บันทึก / ส่งออก ----------
  function cleaned() {
    var d = clone(ed.data);
    d.students = d.students.filter(function (s) { return s.first || s.last || s.id; });
    d.students.forEach(function (s, i) { s.no = i + 1; s.name = M().fullName(s); });
    if (ed.kind === 'pp5') {
      d.indicators = d.indicators.filter(function (i) { return i.max != null || i.code; });
      d.meta.levelName = d.meta.stage + '.' + d.meta.level;
      return M().fillPP5(d, true);
    }
    return M().fillPP6(d, true);
  }
  function validate(d) {
    var errs = [];
    if (ed.kind === 'pp5') {
      if (!d.meta.code) errs.push('ยังไม่ได้กรอกรหัสวิชา');
      if (!d.meta.subject) errs.push('ยังไม่ได้กรอกชื่อวิชา');
    } else if (!d.subjects.length) errs.push('ยังไม่มีรายวิชา');
    var ids = {}, dup = [];
    d.students.forEach(function (s) { if (s.id) { if (ids[s.id]) dup.push(s.id); ids[s.id] = 1; } });
    if (dup.length) errs.push('เลขประจำตัวซ้ำกัน: ' + dup.join(', '));
    return errs;
  }
  // คะแนนที่เกินคะแนนเต็ม: [{ sec, who, what, v, max }]
  function overMax(d) {
    var out = [], nm = function (s) { return s.name || M().fullName(s); };
    function chk(sec, s, what, v, max) { if (typeof v === 'number' && max != null && v > max) out.push({ sec: sec, who: nm(s), what: what, v: v, max: max }); }
    if (ed.kind === 'pp5') {
      var mx = d.maxima || {};
      d.students.forEach(function (s) {
        (d.indicators || []).forEach(function (i) { chk('scores', s, 'ตัวชี้วัด ' + (i.code || '#' + i.idx), (s.scores || {})[i.idx], i.max); });
        var r = s.result || {};
        chk('scores', s, 'ปลายภาค', r.final, mx.final);
        chk('scores', s, 'คะแนนเก็บ', r.collect, mx.collect);
        (d.characteristicItems || []).forEach(function (it) { chk('char', s, 'คุณลักษณะข้อ ' + it.no, ((s.characteristics || {}).items || {})[it.no], it.max); });
      });
    } else {
      var tm = d.meta.termMax || 50;
      d.students.forEach(function (s) {
        ['t1', 't2'].forEach(function (t) {
          (d.subjects || []).forEach(function (sub) {
            var x = (s[t] || {})[sub.code]; if (!x) return;
            var tot = (typeof x.collect === 'number' ? x.collect : 0) + (typeof x.exam === 'number' ? x.exam : 0);
            chk(t, s, (sub.name || sub.code) + ' ภาค ' + t.slice(1) + ' (เก็บ+สอบ)', tot, tm);
          });
        });
      });
    }
    return out;
  }
  function overMsg(o) { return o.who + ' · ' + o.what + ' ได้ ' + o.v + ' (เต็ม ' + o.max + ')'; }
  async function save() {
    var d = cleaned(), errs = validate(d);
    if (errs.length) { ctx.toast(errs.join(' · '), 'err'); return; }
    var om = overMax(d);
    if (om.length) {
      ed.section = om[0].sec; ctx.rerender();
      ctx.toast('❌ ยังบันทึกไม่ได้: มีคะแนนเกินคะแนนเต็ม ' + om.length + ' ช่อง (ช่องสีแดง) — ' + om.slice(0, 3).map(overMsg).join(' / ') + (om.length > 3 ? ' …' : '') + ' · แก้ให้ไม่เกินคะแนนเต็มแล้วกดบันทึกอีกครั้ง', 'err');
      return;
    }
    if (!d.students.length && !confirm('ยังไม่มีรายชื่อนักเรียน บันทึกต่อหรือไม่?')) return;
    var noId = d.students.filter(function (s) { return !s.id; }).length;
    try {
      ctx.setBusy('กำลังบันทึก...');
      var t0 = targetOf(ed);
      var rec = await ctx.saveEdited(ed.kind, d, ed.oldKey);
      clearTimeout(draftTimer); draftDel(t0); draftDel(targetOf({ oldKey: rec.key }));
      ed.oldKey = rec.key; ed.dirty = false;
      ctx.toast('บันทึกแล้ว' + (noId ? ' (มี ' + noId + ' คนที่ยังไม่มีเลขประจำตัว จะค้นหาผลในหน้าประกาศผลไม่ได้)' : ''), noId ? 'info' : 'ok');
      ed = null;
      ctx.rerender();
    } catch (e) {
      console.error(e);
      ctx.toast('บันทึกไม่สำเร็จ: ' + (e && e.message ? e.message : e), 'err');
    } finally { ctx.setBusy(''); }
  }
  async function downloadExcel(format) {
    var d = cleaned();
    if (ed.kind === 'pp5' && !d.meta.code) { ctx.toast('กรอกรหัสวิชาก่อน', 'err'); ed.section = 'info'; ctx.rerender(); return; }
    try {
      ctx.setBusy('กำลังสร้างไฟล์...');
      var f = await ctx.buildFile(ed.kind, d, format);
      ctx.downloadBlob(f.blob, ctx.fileNameFor(ed.kind, d.meta, f.ext));
      ctx.toast('ดาวน์โหลดแล้ว' + (f.original ? ' (รูปแบบต้นฉบับ เปิดใน Excel แล้วสูตรจะคำนวณให้เอง)' : '') + ' กรอกเสร็จแล้วอัปโหลดกลับเข้าระบบได้เลย', 'ok');
    } catch (e) {
      ctx.toast('สร้างไฟล์ไม่สำเร็จ: ' + (e && e.message ? e.message : e), 'err');
    } finally { ctx.setBusy(''); }
  }

  window.PP5Editor = {
    open: open, close: close, render: render, newPP5Data: newPP5Data,
    active: function () { return !!ed; },
    drafts: draftList, dropDraft: draftDel,
    kind: function () { return ed ? ed.kind : null; },
    title: function () { return ed && ed.kind === 'pp5' ? ((ed.data.meta.code || '') + ' ' + (ed.data.meta.subject || '')).trim() : ''; }
  };
})();
