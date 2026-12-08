/* รวบรวมผลรายคนจาก ปพ.5 / ปพ.6 ของห้อง เพื่อประกาศผลให้ผู้ปกครอง + แท็บตั้งค่าการประกาศผล */
(function () {
  'use strict';

  var ctx = null;
  var M = function () { return window.PP5Model; };
  function esc(v) { return ctx.esc(v); }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function r2(v) { return v == null ? null : Math.round(v * 100) / 100; }
  function schoolName(s) { s = s || ''; return !s || /^โรงเรียน/.test(s) ? s : 'โรงเรียน' + s; }

  // ---------- รวบรวมข้อมูลของห้อง ----------
  function compileClass(c) {
    var cls = c.classInfo(), p6 = c.pp6Record(), recs = c.classRecords().filter(function (r) { return r.data; });
    if (p6 && !p6.data) p6 = null;
    var map = {}, order = [], skipped = 0;
    function base(s) {
      if (!s.id) return null;
      var k = String(s.id).trim();
      if (!map[k]) { map[k] = { id: k, nid4: '', no: s.no, name: s.name || M().fullName(s), first: s.first || '', mid: null, final: null }; order.push(k); }
      if (s.nid4 && !map[k].nid4) map[k].nid4 = s.nid4;
      return map[k];
    }
    var all = (p6 ? [p6] : []).concat(recs);
    all.forEach(function (r) { r.data.students.forEach(function (s) { if (!base(s)) skipped++; }); });
    // นักเรียนทุกคนในทะเบียนของห้องนี้ (แม้ยังไม่มีคะแนนในไฟล์ใด) เพื่อให้ผู้ปกครองค้นเจอเสมอ
    var cr0 = c.classRoster ? c.classRoster() : null;
    if (cr0) cr0.forEach(function (s) { base({ id: s.id, no: s.no, name: M().fullName(s), first: s.first, nid4: s.nid4 }); });
    // เลขบัตร 4 ตัวท้ายจากทะเบียนรายชื่อ (ใช้ยืนยันตัวตนผู้ปกครอง)
    var reg = c.rosterById ? c.rosterById() : {};
    order.forEach(function (k) { if (!map[k].nid4 && reg[k] && reg[k].s.nid4) map[k].nid4 = reg[k].s.nid4; });
    // ปีปัจจุบัน: แสดงคะแนนเฉพาะวิชาที่ครูกด "ยืนยันประกาศคะแนน" ของภาคนั้นแล้ว · วิชาอื่นขึ้นว่า "รอประกาศ"
    // (ปีเก่า / วิชาที่ไม่มีไฟล์ ปพ.5 ในระบบ แสดงตามปกติ)
    var gate = c.curYear && +cls.year >= +c.curYear();
    var pend = { 1: {}, 2: {} };
    if (gate) recs.forEach(function (r) {
      var cf = r.settings && r.settings.confirm || {}, code = r.data.meta.code;
      if (!cf.t1) pend[1][code] = 1;
      if (!cf.t2) pend[2][code] = 1;
    });
    function hold(list, t, keys) {
      var any = false;
      list.forEach(function (x) { if (pend[t][x.code]) { any = true; x.pending = true; keys.forEach(function (k) { x[k] = null; }); } });
      return any;
    }
    var meta = p6 ? p6.data.meta : null;
    var className = meta ? meta.className : M().stageName((recs[0] && recs[0].data.meta.stage) || 'ป', cls.level) + '/' + cls.room;
    var school = schoolName((meta && meta.school) || (recs[0] && recs[0].data.meta.school) || '');

    // ผลกลางปี
    if (p6) {
      var max = meta.termMax || 50;
      p6.data.students.forEach(function (s) {
        var b = s.id && map[String(s.id).trim()];
        if (!b) return;
        var subs = p6.data.subjects.map(function (sub) { var x = s.t1[sub.code] || {}; return { code: sub.code, name: sub.name, collect: num(x.collect), exam: num(x.exam), total: num(x.total) }; });
        hold(subs, 1, ['collect', 'exam', 'total']);
        if (!subs.some(function (x) { return x.total != null || x.collect != null || x.exam != null; })) return;
        var a = (s.attendance && s.attendance.t1) || {};
        b.mid = { source: 'pp6', max: max, subjects: subs, attendance: { total: num(a.total), present: num(a.present), pct: a.total ? r2(a.present / a.total * 100) : null } };
      });
    } else if (recs.length) {
      // ไม่มี ปพ.6: คิดคะแนนภาคเรียนที่ 1 (เต็ม 50) จาก ปพ.5 แบบเดียวกับใบ ปพ.6
      order.forEach(function (k) {
        var b = map[k], subs = [], att = null;
        recs.forEach(function (r) {
          var s = r.data.students.filter(function (x) { return String(x.id).trim() === k; })[0];
          var t1 = s ? M().pp5TermScores(r.data, s).t1 : null;
          subs.push({ code: r.data.meta.code, name: r.data.meta.subject, collect: t1 ? t1.collect : null, exam: t1 ? t1.exam : null, total: t1 ? t1.total : null });
          if (!att && s && s.attendance && s.attendance.t1 && s.attendance.t1.pct != null) att = { pct: s.attendance.t1.pct };
        });
        hold(subs, 1, ['collect', 'exam', 'total']);
        if (subs.length && subs.some(function (x) { return !x.pending; })) b.mid = { source: 'pp6', max: 50, subjects: subs, attendance: att, partial: subs.some(function (x) { return x.total == null && !x.pending; }) };
      });
    }

    // ผลปลายปี (เฉพาะคนที่มีเกรดครบทุกวิชา)
    var hasT2 = p6 && p6.data.students.some(function (s) { return Object.keys(s.t2 || {}).some(function (k) { return s.t2[k]; }); });
    if (p6 && hasT2) {
      var list = window.PP6Report.computeWith(p6, c.reportCtx, { gradeMode: 'year' });
      list.forEach(function (x) {
        var b = x.s.id && map[String(x.s.id).trim()];
        if (!b) return;
        var complete = x.rows.every(function (r) { return r.grade != null && r.basis !== 'term1'; });
        if (!complete && !x.rows.some(function (r) { return r.t2 != null || r.total != null; })) return;
        var cr = x.rows.reduce(function (a, r) { return a + (typeof r.grade === 'number' && r.sub.credit ? r.sub.credit : 0); }, 0);
        b.final = {
          subjects: x.rows.map(function (r) { return { code: r.sub.code, name: r.sub.name, credit: r.sub.credit, basic: r.sub.basic, t1: r.t1, t2: r.t2, total: r.total, grade: r.grade }; }),
          gpa: r2(x.gpa), pct: r2(x.pct), credits: cr, attPct: x.attPct, ind: { total: x.indTot, passed: x.indPassed },
          chars: x.s.characteristics && x.s.characteristics.summary || '', rtw: x.s.rtw && x.s.rtw.result || '',
          acts: x.acts, promote: complete ? x.promote : null, grad: meta.level === 6, partial: !complete
        };
        if (!complete) b.final.subjects.forEach(function (r, i) { if (x.rows[i].basis === 'term1') r.grade = null; });
        if (hold(b.final.subjects, 2, ['t1', 't2', 'total', 'grade'])) { b.final.gpa = null; b.final.pct = null; b.final.promote = null; b.final.partial = true; }
        if (!b.final.subjects.some(function (r) { return !r.pending; })) b.final = null;
      });
    } else if (!p6 && recs.length) {
      order.forEach(function (k) {
        var b = map[k], rows = [], ok = true, attS = [];
        recs.forEach(function (r) {
          var s = r.data.students.filter(function (x) { return String(x.id).trim() === k; })[0];
          var res = s && s.result || {};
          var g = res.rms || (res.grade === '' || res.grade == null ? null : parseFloat(res.grade));
          if (g == null || res.final == null && r.data.maxima.final) { ok = false; if (res.final == null) g = null; }
          rows.push({ code: r.data.meta.code, name: r.data.meta.subject, credit: r.data.meta.credit, basic: r.data.meta.type !== 'เพิ่มเติม',
            collect: num(res.collect), exam: num(res.final), total: res.final == null ? null : num(res.total), grade: g });
          if (s && s.attendance && s.attendance.year && s.attendance.year.pct != null) attS.push(s.attendance.year.pct);
        });
        if (!rows.length || !rows.some(function (r) { return r.exam != null || r.grade != null; })) return;
        if (hold(rows, 2, ['collect', 'exam', 'total', 'grade'])) ok = false;
        if (!rows.some(function (r) { return !r.pending; })) return;
        var cr = 0, gp = 0, pp = 0;
        var allPass = rows.every(function (r) { return typeof r.grade === 'number' && r.grade >= 1; });
        rows.forEach(function (r) { if (typeof r.grade === 'number' && r.credit) { cr += r.credit; gp += r.grade * r.credit; pp += (r.total || 0) * r.credit; } });
        b.final = { subjects: rows, gpa: ok && cr ? r2(gp / cr) : null, pct: ok && cr ? r2(pp / cr) : null, credits: cr, attPct: attS.length ? r2(attS.reduce(function (a, v) { return a + v; }, 0) / attS.length) : null, promote: ok ? (allPass ? true : false) : null, grad: cls.level === 6, partial: !ok };
      });
    }

    return {
      key: cls.year + '|' + cls.level + '|' + cls.room, year: cls.year, level: cls.level, room: cls.room,
      className: className, school: school, teacher: meta ? meta.teacher : '', updatedAt: Date.now(),
      logo: p6 && p6.data.images && p6.data.images.logo || null,
      skipped: skipped, students: order.map(function (k) { return map[k]; }).sort(function (a, b) { return a.no - b.no; })
    };
  }

  function studentView(pub, s) {
    return { id: s.id, name: s.name, first: s.first, years: [{ year: pub.year, className: pub.className, no: s.no, school: pub.school, mid: s.mid, final: s.final }] };
  }

  // ---------- เผยแพร่อัตโนมัติหลังมีการเปลี่ยนแปลง ----------
  var timers = {};
  function autoPublish(c, cls) {
    var store = c.store();
    if (!store || !store.publish) return;
    if (store.role !== 'admin' && store.flags && store.flags.allowPublish === false) return; // ผู้ดูแลปิดการเผยแพร่ไว้
    var key = cls.year + '|' + cls.level + '|' + cls.room;
    clearTimeout(timers[key]);
    timers[key] = setTimeout(function () { publishClass(c).then(function (n) { if (n != null) c.toast('อัปเดตหน้าประกาศผลแล้ว (' + n + ' คน)', 'ok'); }, function (e) { c.toast('อัปเดตหน้าประกาศผลไม่สำเร็จ: ' + e.message, 'err'); }); }, 600);
  }
  async function publishClass(c) {
    var pub = compileClass(c);
    var store = c.store();
    if (!pub.students.length) { await store.unpublish(pub.key); return 0; }
    await store.publish(pub.key, pub);
    return pub.students.length;
  }

  // ---------- แท็บ "ประกาศผล" ----------
  var view = { stu: null, cfg: null, status: null, loading: false };

  function render(el, c) {
    ctx = c;
    var store = c.store(), server = !!(store && store.publish);
    // ครู / ระบบโรงเรียน / ผอ.: แสดงแค่ลิงก์ส่งผู้ปกครอง (แอดมินเป็นผู้อัปเดตหน้าประกาศผล)
    if (server && store.role !== 'admin') {
      var url = store.publicUrl || window.PP5_HOME || '';
      var msg = 'ตรวจสอบผลการเรียนของนักเรียนได้ที่ ' + url;
      el.innerHTML = '<div class="card pb-link"><div class="pb-ic">📢</div><h2>ลิงก์ประกาศผลสำหรับผู้ปกครอง</h2>' +
        '<p>ส่งลิงก์นี้ให้ผู้ปกครอง แล้วกรอกเลขประจำตัวนักเรียนเพื่อดูผลการเรียน</p>' +
        '<div class="pb-url"><input id="pbUrl" readonly value="' + esc(url) + '"></div>' +
        '<div class="pb-acts"><button class="btn pri" data-pb="copyUrl">📋 คัดลอกลิงก์</button>' +
        '<a class="btn line" href="https://line.me/R/msg/text/?' + encodeURIComponent(msg) + '" target="_blank" rel="noopener">💬 ส่งทาง LINE</a>' +
        '<a class="btn" href="' + esc(url) + '" target="_top">👁 เปิดหน้าประกาศผล</a></div>' +
        '<p class="sub">ข้อมูลบนหน้าประกาศผลอัปเดตโดยแอดมิน</p></div>';
      el.onclick = function (e) {
        if (!e.target.closest('[data-pb="copyUrl"]')) return;
        var inp = document.getElementById('pbUrl');
        var done = function () { c.toast('คัดลอกลิงก์แล้ว', 'ok'); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { inp.select(); document.execCommand('copy'); done(); });
        else { inp.select(); document.execCommand('copy'); done(); }
      };
      el.onchange = null;
      return;
    }
    var cls = c.classInfo(), pub = compileClass(c);
    var h = '<h2 class="sec">ประกาศผลการเรียนสำหรับผู้ปกครอง</h2>';
    if (!server) {
      h += '<p class="note">รุ่นนี้เก็บข้อมูลในเครื่อง จึงเปิดให้ผู้ปกครองดูไม่ได้ ใช้รุ่น Google Apps Script เพื่อเปิดหน้าประกาศผลจริง ด้านล่างเป็นตัวอย่างหน้าที่ผู้ปกครองจะเห็น</p>';
    } else {
      if (!view.cfg && !view.loading) {
        view.loading = true;
        Promise.all([store.getPublicCfg(), store.publicStatus()]).then(function (r) { view.cfg = r[0]; view.status = r[1]; view.loading = false; c.rerender(); }, function (e) { view.loading = false; c.toast('โหลดการตั้งค่าไม่สำเร็จ: ' + e.message, 'err'); });
      }
      h += cfgCard(c);
    }
    // สถานะห้องนี้
    var nId = pub.students.length, nNid = pub.students.filter(function (s) { return s.nid4; }).length;
    var nMid = pub.students.filter(function (s) { return s.mid; }).length, nFin = pub.students.filter(function (s) { return s.final; }).length;
    var st = view.status && view.status[pub.key];
    h += '<div class="card rc-panel"><h3>ข้อมูลประกาศผลของชั้น ' + esc(c.className()) + ' ปีการศึกษา ' + esc(cls.year) + '</h3><div class="tiles" style="margin:0">' +
      tileH('นักเรียนที่ค้นหาได้', nId + ' คน', pub.skipped ? 'ไม่มีเลขประจำตัว ' + pub.skipped + ' รายการ' : 'ทุกคนมีเลขประจำตัว') +
      tileH('ผลกลางปี', nMid + ' คน', nMid ? 'มีคะแนนภาคเรียนที่ 1' : 'ยังไม่มีคะแนนภาค 1') +
      tileH('ผลปลายปี', nFin + ' คน', nFin ? 'มีเกรดครบทุกวิชา' : 'ยังไม่มีเกรดครบ') +
      tileH('บัตร ปชช. 4 ตัวท้าย', nNid + ' / ' + nId, 'ใช้เมื่อเปิดการยืนยันตัวตน') + '</div>';
    if (server) h += '<div class="rc-actions"><button class="btn pri" data-pb="pubClass">อัปเดตข้อมูลห้องนี้</button><button class="btn" data-pb="pubAll">อัปเดตทุกห้อง</button>' +
      '<span class="sub" style="margin:0;align-self:center">' + (st ? 'อัปเดตล่าสุด ' + new Date(st.updatedAt).toLocaleString('th-TH') : 'ยังไม่เคยเผยแพร่ห้องนี้') + '</span></div>' +
      '<p class="sub" style="margin-top:8px">ครูอัปโหลด/บันทึกไฟล์แล้ว หน้าประกาศผลจะยังไม่เปลี่ยน จนกว่าแอดมินกด "อัปเดต"</p>';
    h += '</div>';

    // ตัวอย่าง
    h += '<h2 class="sec" style="margin-top:18px">ตัวอย่างหน้าที่ผู้ปกครองเห็น</h2>';
    if (!pub.students.length) h += '<div class="card empty-state"><b>ยังไม่มีข้อมูลนักเรียนที่มีเลขประจำตัวในห้องนี้</b>อัปโหลดหรือกรอก ปพ.5 / ปพ.6 ก่อน</div>';
    else {
      if (!pub.students.some(function (s) { return s.id === view.stu; })) view.stu = pub.students[0].id;
      h += '<div class="rc-preview-bar"><select id="pbStu">' + pub.students.map(function (s) { return '<option value="' + esc(s.id) + '"' + (s.id === view.stu ? ' selected' : '') + '>' + s.no + '. ' + esc(s.name) + ' (' + esc(s.id) + ')</option>'; }).join('') + '</select></div>' +
        '<div class="pub-page pub-preview"><div class="pub-main" style="margin-top:0;padding:0" id="pbPrev"></div></div>';
    }
    el.innerHTML = h;
    var prev = document.getElementById('pbPrev');
    if (prev) {
      var s = pub.students.filter(function (x) { return x.id === view.stu; })[0];
      window.PP5Public.renderStudent(prev, studentView(pub, s), { actions: false, page: false });
    }
    el.onclick = onClick; el.onchange = onChange;
  }
  function tileH(k, v, s) { return '<div class="card tile"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div><div class="s">' + esc(s) + '</div></div>'; }

  function cfgCard(c) {
    var cfg = view.cfg;
    if (!cfg) return '<div class="card rc-panel"><b>กำลังโหลดการตั้งค่า...</b></div>';
    var years = {};
    c.allYears().forEach(function (y) { years[y] = 1; });
    Object.keys(cfg.years || {}).forEach(function (y) { years[y] = 1; });
    var h = '<div class="card rc-panel"><h3>หน้าประกาศผล</h3>' +
      (cfg.url ? '<p style="margin:0 0 10px">ลิงก์สำหรับผู้ปกครอง: <a href="' + esc(cfg.url) + '" target="_blank" rel="noopener">' + esc(cfg.url) + '</a> <button class="btn" data-pb="copy">คัดลอกลิงก์</button></p>' : '') +
      '<div class="ed-form" style="padding:0;border:0;box-shadow:none">' +
      '<label class="ed-f"><span>หัวข้อหน้าเว็บ</span><input data-cfg="title" value="' + esc(cfg.title || 'ประกาศผลการเรียน') + '"></label>' +
      '<label class="ed-f"><span>ชื่อโรงเรียน</span><input data-cfg="school" value="' + esc(cfg.school || '') + '" placeholder="เช่น โรงเรียนวัดทุ่งแฝก"></label>' +
      '<label class="ed-f wide"><span>ข้อความประกาศ (ไม่บังคับ)</span><input data-cfg="announcement" value="' + esc(cfg.announcement || '') + '" placeholder="เช่น ประกาศผลปลายปี 31 มี.ค. 2569 ติดต่อครูประจำชั้นได้ที่..."></label>' +
      '<label class="ed-f wide"><span>วิธีค้นหาผล</span><select data-cfg="verify">' +
      '<option value="id"' + (cfg.verify !== 'id+nid4' ? ' selected' : '') + '>เลขประจำตัวนักเรียนอย่างเดียว</option>' +
      '<option value="id+nid4"' + (cfg.verify === 'id+nid4' ? ' selected' : '') + '>เลขประจำตัวนักเรียน + เลขบัตรประชาชน 4 ตัวท้าย (แนะนำ)</option></select></label></div>' +
      (cfg.verify !== 'id+nid4' ? '<p class="note" style="margin-top:10px">ค้นหาด้วยเลขประจำตัวอย่างเดียว ใครก็ลองพิมพ์เลขแล้วเห็นผลการเรียนของเด็กคนอื่นได้ (เลขประจำตัวมักเรียงกัน) แนะนำให้ใช้แบบมีเลขบัตรประชาชน 4 ตัวท้ายด้วย</p>' : '') +
      '<h3 style="margin-top:14px">เปิดให้ดูผล</h3><table class="rc-yt"><thead><tr><th>ปีการศึกษา</th><th>ผลกลางปี (คะแนน)</th><th>ผลปลายปี (เกรด)</th></tr></thead><tbody>' +
      Object.keys(years).sort().reverse().map(function (y) {
        var v = (cfg.years || {})[y] || { mid: true, final: true };
        return '<tr><td>' + esc(y) + '</td><td><label class="chk"><input type="checkbox" data-yr="' + y + '" data-k="mid"' + (v.mid ? ' checked' : '') + '> เปิด</label></td>' +
          '<td><label class="chk"><input type="checkbox" data-yr="' + y + '" data-k="final"' + (v.final ? ' checked' : '') + '> เปิด</label></td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="rc-actions"><button class="btn pri" data-pb="saveCfg">บันทึกการตั้งค่า</button></div></div>';
    return h;
  }

  async function onClick(e) {
    var b = e.target.closest('[data-pb]');
    if (!b) return;
    var a = b.dataset.pb, store = ctx.store();
    try {
      if (a === 'copy') { await navigator.clipboard.writeText(view.cfg.url); ctx.toast('คัดลอกลิงก์แล้ว', 'ok'); }
      else if (a === 'saveCfg') {
        var cfg = JSON.parse(JSON.stringify(view.cfg)); delete cfg.url;
        document.querySelectorAll('[data-cfg]').forEach(function (i) { cfg[i.dataset.cfg] = i.value.trim(); });
        cfg.years = cfg.years || {};
        document.querySelectorAll('[data-yr]').forEach(function (i) { var y = i.dataset.yr; cfg.years[y] = cfg.years[y] || { mid: true, final: true }; cfg.years[y][i.dataset.k] = i.checked; });
        ctx.setBusy('กำลังบันทึก...');
        await store.savePublicCfg(cfg);
        view.cfg = Object.assign(cfg, { url: view.cfg.url });
        ctx.toast('บันทึกการตั้งค่าหน้าประกาศผลแล้ว', 'ok');
      } else if (a === 'pubClass') {
        ctx.setBusy('กำลังอัปเดตหน้าประกาศผล...');
        var n = await publishClass(ctx);
        view.status = await store.publicStatus();
        ctx.toast('อัปเดตแล้ว ' + n + ' คน', 'ok');
      } else if (a === 'pubAll') {
        var classes = ctx.allClasses(), done = 0, total = 0;
        for (var i = 0; i < classes.length; i++) {
          ctx.setBusy('กำลังอัปเดต ' + (i + 1) + '/' + classes.length + ' ห้อง...');
          var cc = await ctx.withClass(classes[i]);
          total += await publishClass(cc); done++;
        }
        view.status = await store.publicStatus();
        ctx.toast('อัปเดตแล้ว ' + done + ' ห้อง ' + total + ' คน', 'ok');
      }
    } catch (err) {
      ctx.toast('ไม่สำเร็จ: ' + (err && err.message ? err.message : err), 'err');
    } finally { ctx.setBusy(''); ctx.rerender(); }
  }
  function onChange(e) {
    var t = e.target;
    if (t.id === 'pbStu') { view.stu = t.value; ctx.rerender(); return; }
    if (t.dataset.cfg && view.cfg) { view.cfg[t.dataset.cfg] = t.value.trim(); if (t.dataset.cfg === 'verify') ctx.rerender(); return; }
    if (t.dataset.yr && view.cfg) {
      var y = t.dataset.yr; view.cfg.years = view.cfg.years || {};
      view.cfg.years[y] = view.cfg.years[y] || { mid: true, final: true };
      view.cfg.years[y][t.dataset.k] = t.checked;
    }
  }

  window.PP5Publish = { compileClass: compileClass, render: render, autoPublish: autoPublish, publishClass: publishClass, studentView: studentView };
})();
