'use strict';

/* ================================================================
   DEFAULTS & CONSTANTS
   ================================================================ */
const DEFAULT_GRADES = ['الصف الأول','الصف الثاني','الصف الثالث','الصف الرابع','الصف الخامس','الصف السادس'];
const DEFAULT_SECTIONS = ['أ','ب','ج','د'];
const STAFF_ROLES = ['مدير','معاون','متابع','محاسب','فني','حارس','خدمات'];
const EXPENSE_CATS = ['مستلزمات مكتبية','صيانة','رواتب','مرافق عامة','نظافة','أجهزة وتقنية','احتفالات','أخرى'];
const DEFAULT_MONTHS = [
  'أيلول 2025','تشرين الأول 2025','تشرين الثاني 2025','كانون الأول 2025',
  'كانون الثاني 2026','شباط 2026','آذار 2026','نيسان 2026','أيار 2026'
];
const DEFAULT_CREDENTIALS = { username: 'admin', password: '1234' };

/* ================================================================
   UTILITIES
   ================================================================ */
function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function load(k, fb) {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch(e) { return fb; }
}
function persist(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
function today()     { return new Date().toISOString().slice(0,10); }
function fmt(n)      { return Number(n || 0).toLocaleString(); }
function emptyInst() { return [null,null,null,null,null,null,null,null]; }

function makeMonthly() {
  return DEFAULT_MONTHS.map(m => ({month:m, sessions:0, bonus:0, deduction:0}));
}
function totalPaid(s)   { return s.installments.reduce((a,x) => a + (x ? x.amount : 0), 0); }
function paidCount(s)   { return s.installments.filter(Boolean).length; }
function remAmt(s)      { return Math.max(0, s.totalFee - totalPaid(s)); }
function mTotal(base,m) { return base + (m.bonus || 0) - (m.deduction || 0); }
function yearsService(y){ return Math.max(0, new Date().getFullYear() - y); }

/* ================================================================
   SETTINGS HELPERS
   ================================================================ */
function getSettings() { return load('sm_settings', null); }
function getGrades()   { return getSettings()?.grades || DEFAULT_GRADES; }
function getSections(grade) {
  const s = getSettings();
  return s?.sections?.[grade] || DEFAULT_SECTIONS;
}
function getSchoolName()    { return getSettings()?.schoolName || 'نظام إدارة المدرسة'; }
function getAcademicYear()  { return getSettings()?.academicYear || '2025 – 2026'; }

function gradeOpts(sel) {
  return getGrades().map(g => `<option value="${esc(g)}"${g===sel?' selected':''}>${esc(g)}</option>`).join('');
}
function sectionOpts(grade, sel) {
  return getSections(grade).map(s => `<option value="${esc(s)}"${s===sel?' selected':''}>${esc(s)}</option>`).join('');
}
function roleOpts(sel) {
  return STAFF_ROLES.map(r => `<option value="${esc(r)}"${r===sel?' selected':''}>${esc(r)}</option>`).join('');
}
function catOpts(sel) {
  return EXPENSE_CATS.map(c => `<option value="${esc(c)}"${c===sel?' selected':''}>${esc(c)}</option>`).join('');
}

/* ================================================================
   STUDENT NAME HELPERS
   ================================================================ */
function getStudentName(s) {
  if (s.firstName) return `${s.firstName} ${s.fatherName || ''}`.trim();
  return s.fullName || '';
}
function getStudentFatherName(s) {
  return s.fatherName || '';
}

/* ================================================================
   STATE
   ================================================================ */
let students   = load('sm_students', []);
let staff      = load('sm_staff',    []);
let teachers   = load('sm_teachers', []);
let expenses   = load('sm_expenses', []);
let eodRecords = load('sm_eod',      []);

let activeTab   = 'tab-students';
let studSearch  = '';
let studGrade   = '';
let staffSubTab = 'admin';
let expSearch   = '';

let rcvQuery      = '';
let rcvStudentId  = null;
let rcvInstNum    = 1;
let rcvFamilyId   = null;

let sfEditId   = null;
let sfSiblings = [];

/* ================================================================
   SAVE HELPERS
   ================================================================ */
function saveStudents(arr) { students = arr; persist('sm_students', arr); }
function saveStaff(arr)    { staff    = arr; persist('sm_staff',    arr); }
function saveTeachers(arr) { teachers = arr; persist('sm_teachers', arr); }
function saveExpenses(arr) { expenses = arr; persist('sm_expenses', arr); }
function saveEod(arr)      { eodRecords = arr; persist('sm_eod',    arr); }

/* ================================================================
   TAB MANAGEMENT
   ================================================================ */
function setTab(id) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.tab === id));
  activeTab = id;
  renderTab(id);
}

function renderTab(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const map = {
    'tab-students':  renderStudentsTab,
    'tab-receive':   renderReceiveTab,
    'tab-eod':       renderEodTab,
    'tab-staff':     renderStaffTab,
    'tab-expenses':  renderExpensesTab,
    'tab-dashboard': renderDashboardTab,
  };
  el.innerHTML = (map[id] || (() => ''))();
  attachTabEvents(id, el);
}

function refresh() { renderTab(activeTab); }

/* ================================================================
   MODAL HELPERS
   ================================================================ */
function openModal(html) {
  const root = document.getElementById('modal-root');
  root.innerHTML = html;
  root.querySelector('.modal-overlay')?.addEventListener('click', e => {
    if (e.target.classList.contains('modal-overlay')) closeModal();
  });
}
function closeModal() { document.getElementById('modal-root').innerHTML = ''; }

/* ================================================================
   AUTH SYSTEM
   ================================================================ */
function isLoggedIn() { return !!sessionStorage.getItem('sm_session'); }

function logout() {
  sessionStorage.removeItem('sm_session');
  location.reload();
}

function renderLoginScreen() {
  const screen = document.getElementById('login-screen');
  screen.style.display = 'flex';
  screen.innerHTML = `
    <div class="login-card">
      <div class="login-logo"><i class="fas fa-school"></i></div>
      <h2>نظام إدارة المدرسة</h2>
      <p class="login-subtitle">يرجى تسجيل الدخول للمتابعة</p>
      <div class="login-error" id="login-error">اسم المستخدم أو كلمة المرور غير صحيحة</div>
      <form id="login-form">
        <div class="form-group">
          <label><i class="fas fa-user" style="margin-left:6px"></i>اسم المستخدم</label>
          <input type="text" id="login-user" placeholder="أدخل اسم المستخدم" autocomplete="username">
        </div>
        <div class="form-group">
          <label><i class="fas fa-lock" style="margin-left:6px"></i>كلمة المرور</label>
          <input type="password" id="login-pass" placeholder="أدخل كلمة المرور" autocomplete="current-password">
        </div>
        <button type="submit" class="btn btn-primary" style="margin-top:8px">
          <i class="fas fa-sign-in-alt"></i> دخول
        </button>
      </form>
      <div style="text-align:center;margin-top:16px;color:var(--text-muted);font-size:0.8rem">
        بيانات افتراضية: admin / 1234
      </div>
    </div>`;

  screen.querySelector('#login-form').addEventListener('submit', e => {
    e.preventDefault();
    const u = screen.querySelector('#login-user').value.trim();
    const p = screen.querySelector('#login-pass').value;
    const creds = load('sm_credentials', DEFAULT_CREDENTIALS);
    if (u === creds.username && p === creds.password) {
      sessionStorage.setItem('sm_session', '1');
      screen.style.display = 'none';
      const settings = getSettings();
      if (!settings) {
        renderSetupScreen();
      } else {
        initApp();
      }
    } else {
      screen.querySelector('#login-error').style.display = 'block';
    }
  });
}

/* ================================================================
   SETUP SYSTEM
   ================================================================ */
let setupGrades = [...DEFAULT_GRADES];
let setupSections = {};

function renderSetupScreen() {
  setupGrades = [...DEFAULT_GRADES];
  setupSections = {};
  setupGrades.forEach(g => { setupSections[g] = [...DEFAULT_SECTIONS]; });

  const screen = document.getElementById('setup-screen');
  screen.style.display = 'block';
  screen.innerHTML = `
    <div class="setup-card">
      <h2><i class="fas fa-cog"></i> إعدادات النظام الأولية</h2>
      <p class="setup-subtitle">يرجى ملء بيانات المدرسة قبل البدء. يمكنك تغييرها لاحقاً.</p>

      <div class="form-group">
        <label><i class="fas fa-school" style="margin-left:6px"></i>اسم المدرسة *</label>
        <input type="text" id="setup-school-name" placeholder="مثال: ثانوية الغربية الأهلية للبنات" value="ثانوية الغربية الأهلية للبنات">
      </div>
      <div class="form-group">
        <label><i class="fas fa-calendar" style="margin-left:6px"></i>العام الدراسي *</label>
        <input type="text" id="setup-year" placeholder="مثال: 2025 – 2026" value="2025 – 2026">
      </div>

      <p class="section-title"><i class="fas fa-layer-group"></i> الصفوف والشُعب</p>
      <p style="font-size:0.82rem;color:var(--text-muted);margin-bottom:12px">
        أدخل الشعب لكل صف (مفصولة بفاصلة، مثال: أ، ب، ج)
      </p>
      <div id="setup-grades-list"></div>

      <div class="form-group" style="margin-top:16px">
        <label>إضافة صف جديد</label>
        <div style="display:flex;gap:8px">
          <input type="text" id="setup-new-grade" placeholder="اسم الصف الجديد" style="flex:1">
          <button type="button" id="setup-add-grade-btn" class="btn" style="width:auto;padding:11px 16px;background:var(--accent-glow);color:var(--accent-light);border:1px solid rgba(59,130,246,0.3)">
            <i class="fas fa-plus"></i> إضافة
          </button>
        </div>
      </div>

      <button type="button" id="setup-save-btn" class="btn btn-primary" style="margin-top:8px">
        <i class="fas fa-save"></i> حفظ الإعدادات والبدء
      </button>
    </div>`;

  renderSetupGradesList();

  screen.querySelector('#setup-add-grade-btn').addEventListener('click', () => {
    const inp = screen.querySelector('#setup-new-grade');
    const name = inp.value.trim();
    if (!name) return;
    if (!setupGrades.includes(name)) {
      setupGrades.push(name);
      setupSections[name] = [...DEFAULT_SECTIONS];
    }
    inp.value = '';
    renderSetupGradesList();
  });

  screen.querySelector('#setup-save-btn').addEventListener('click', () => {
    const schoolName = screen.querySelector('#setup-school-name').value.trim();
    const academicYear = screen.querySelector('#setup-year').value.trim();
    if (!schoolName || !academicYear) {
      alert('يرجى إدخال اسم المدرسة والعام الدراسي');
      return;
    }
    const sections = {};
    setupGrades.forEach(g => {
      const inp = screen.querySelector(`[data-grade-sections="${CSS.escape(g)}"]`);
      if (inp) {
        sections[g] = inp.value.split(',').map(s => s.trim()).filter(Boolean);
        if (sections[g].length === 0) sections[g] = [...DEFAULT_SECTIONS];
      } else {
        sections[g] = setupSections[g] || [...DEFAULT_SECTIONS];
      }
    });
    persist('sm_settings', { schoolName, academicYear, grades: setupGrades, sections });
    screen.style.display = 'none';
    initApp();
  });
}

function renderSetupGradesList() {
  const screen = document.getElementById('setup-screen');
  const list = screen.querySelector('#setup-grades-list');
  if (!list) return;
  list.innerHTML = setupGrades.map(g => `
    <div class="grade-row">
      <span class="grade-name">${esc(g)}</span>
      <input type="text" class="grade-sections-input"
        data-grade-sections="${esc(g)}"
        value="${esc((setupSections[g] || DEFAULT_SECTIONS).join('، '))}"
        placeholder="الشعب: أ، ب، ج">
      <button type="button" class="btn btn-sm btn-delete" style="width:auto"
        data-remove-grade="${esc(g)}"><i class="fas fa-times"></i></button>
    </div>`).join('');

  list.querySelectorAll('[data-remove-grade]').forEach(btn => {
    btn.addEventListener('click', () => {
      const g = btn.dataset.removeGrade;
      setupGrades = setupGrades.filter(x => x !== g);
      delete setupSections[g];
      renderSetupGradesList();
    });
  });
}

/* ================================================================
   TAB 1 — STUDENTS
   ================================================================ */
function renderStudentsTab() {
  const filtered = students
    .filter(s => {
      const name = getStudentName(s);
      return (
        (name.includes(studSearch) || (s.code||'').includes(studSearch) || (s.mobile||'').includes(studSearch)) &&
        (!studGrade || s.grade === studGrade)
      );
    })
    .sort((a,b) => a.serial - b.serial);

  let tableHtml = `<div class="empty-state"><i class="fas fa-users-slash"></i><p>لا يوجد طلاب مسجلون بعد</p></div>`;
  if (filtered.length > 0) {
    const rows = filtered.map(s => {
      const paid = totalPaid(s), r = remAmt(s), cnt = paidCount(s);
      const pct  = s.totalFee > 0 ? Math.round((paid / s.totalFee) * 100) : 0;
      let badge = '';
      if      (s.totalFee === 0) badge = `<span class="badge badge-purple">غير محدد</span>`;
      else if (pct >= 100)       badge = `<span class="badge badge-green">مكتمل</span>`;
      else if (pct >= 50)        badge = `<span class="badge badge-amber">${pct}%</span>`;
      else                       badge = `<span class="badge badge-red">${pct}%</span>`;
      return `<tr>
        <td data-label="ت" style="color:var(--text-muted)">${s.serial}</td>
        <td data-label="القيد"><span class="badge badge-blue">${esc(s.code) || '—'}</span></td>
        <td data-label="الاسم" style="font-weight:600;min-width:130px">${esc(getStudentName(s))}</td>
        <td data-label="الصف" style="font-size:.82rem;color:var(--text-secondary);white-space:nowrap">${esc(s.grade)} ${s.section ? '/ '+esc(s.section) : ''}</td>
        <td data-label="الموبايل" style="font-size:.82rem;color:var(--text-secondary);direction:ltr;text-align:left">${esc(s.mobile) || '—'}</td>
        <td data-label="المبلغ">${s.totalFee ? fmt(s.totalFee) : '—'}</td>
        <td data-label="المدفوع" style="color:var(--green-light);font-weight:600">${paid ? fmt(paid) : '—'}</td>
        <td data-label="المتبقي" style="color:${r>0?'var(--red-light)':'var(--green-light)'};font-weight:600">${r > 0 ? fmt(r) : 'مكتمل'}</td>
        <td data-label="الأقساط" style="text-align:center"><span class="badge badge-purple">${cnt}/8</span></td>
        <td data-label="الحالة">${badge}</td>
        <td data-label="">
          <div class="action-btns">
            <button class="btn btn-sm btn-view"   data-action="view-student" data-id="${s.id}"><i class="fas fa-eye"></i></button>
            <button class="btn btn-sm btn-edit"   data-action="edit-student" data-id="${s.id}"><i class="fas fa-pen"></i></button>
            <button class="btn btn-sm btn-delete" data-action="del-student"  data-id="${s.id}"><i class="fas fa-trash"></i></button>
          </div>
        </td>
      </tr>`;
    }).join('');
    tableHtml = `<div class="table-wrap"><table>
      <thead><tr><th>ت</th><th>القيد</th><th>الاسم</th><th>الصف / الشعبة</th><th>الموبايل</th><th>المبلغ</th><th>المدفوع</th><th>المتبقي</th><th>الأقساط</th><th>الحالة</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
  }

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <div class="card-title" style="margin:0"><i class="fas fa-users"></i> قائمة الطلاب</div>
        <button class="btn btn-sm btn-primary" style="width:auto" data-action="open-add-student"><i class="fas fa-plus"></i> إضافة</button>
      </div>
      <div class="search-bar">
        <input type="text" id="stud-search" placeholder="بحث بالاسم أو القيد أو الموبايل..." value="${esc(studSearch)}">
        <select id="stud-grade" style="max-width:160px">
          <option value="">كل الصفوف</option>${gradeOpts(studGrade)}
        </select>
      </div>
      <div style="margin-bottom:10px;font-size:.82rem;color:var(--text-muted)">
        العدد: <strong style="color:var(--accent-light)">${filtered.length}</strong> طالب
      </div>
      ${tableHtml}
    </div>`;
}

function openStudentDetail(id) {
  const s = students.find(x => x.id === id);
  if (!s) return;
  const paid = totalPaid(s), r = remAmt(s), cnt = paidCount(s);
  const pct = s.totalFee > 0 ? Math.min(100, Math.round((paid / s.totalFee) * 100)) : 0;

  const instGrid = s.installments.map((slot, i) => `
    <div class="installment-item${slot ? ' paid' : ''}">
      <div class="inst-label">القسط ${i+1}</div>
      ${slot
        ? `<div class="inst-amount">${fmt(slot.amount)} د.ع</div><div class="inst-date">${slot.date}</div>`
        : `<div class="inst-amount" style="color:var(--text-muted)">لم يُدفع</div>`
      }
    </div>`).join('');

  const siblingsHtml = (s.siblings && s.siblings.length)
    ? `<p class="section-title"><i class="fas fa-users"></i> الإخوة المسجلون</p>
       ${s.siblings.map(sib => `
         <div class="inner-panel" style="margin-bottom:8px">
           <div class="calc-row"><span class="label">الاسم</span><span class="value">${esc(sib.name)}</span></div>
           <div class="calc-row"><span class="label">الصف / الشعبة</span><span class="value">${esc(sib.grade)} ${sib.section ? '/ '+esc(sib.section) : ''}</span></div>
           <div class="calc-row"><span class="label">القيد</span><span class="value">${esc(sib.code) || '—'}</span></div>
         </div>`).join('')}` : '';

  const notesHtml = s.notes
    ? `<div class="inner-panel" style="margin-top:10px">
         <div style="color:var(--text-secondary);font-size:.85rem"><i class="fas fa-sticky-note" style="margin-left:6px"></i>${esc(s.notes)}</div>
       </div>` : '';

  openModal(`
    <div class="modal-overlay" style="display:flex">
      <div class="modal">
        <div class="modal-header">
          <span class="modal-title"><i class="fas fa-user-graduate" style="margin-left:6px"></i>${esc(getStudentName(s))}</span>
          <button class="modal-close" data-action="close-modal"><i class="fas fa-times"></i></button>
        </div>
        <div class="inner-panel">
          <div class="info-row"><span class="info-label">القيد</span><span class="info-value"><span class="badge badge-blue">${esc(s.code) || '—'}</span></span></div>
          <div class="info-row"><span class="info-label">الصف</span><span class="info-value">${esc(s.grade)}</span></div>
          <div class="info-row"><span class="info-label">الشعبة</span><span class="info-value">${esc(s.section) || '—'}</span></div>
          ${s.fatherName ? `<div class="info-row"><span class="info-label">اسم الأب والجد</span><span class="info-value">${esc(s.fatherName)}</span></div>` : ''}
          <div class="info-row"><span class="info-label">موبايل</span><span class="info-value" dir="ltr">${esc(s.mobile) || '—'}</span></div>
          ${s.address ? `<div class="info-row"><span class="info-label">العنوان</span><span class="info-value">${esc(s.address)}</span></div>` : ''}
          ${s.driverName ? `<div class="info-row"><span class="info-label">السائق</span><span class="info-value">${esc(s.driverName)}</span></div>` : ''}
          <div class="info-row"><span class="info-label">تاريخ المباشرة</span><span class="info-value">${s.enrollDate || '—'}</span></div>
          <div class="info-row"><span class="info-label">الحالة الاجتماعية</span><span class="info-value">${esc(s.socialStatus) || '—'}</span></div>
        </div>
        <div class="inner-panel">
          <div class="calc-row"><span class="label">المبلغ الكلي</span><span class="value value-blue">${fmt(s.totalFee)} د.ع</span></div>
          <div class="calc-row"><span class="label">عدد الأقساط المدفوعة</span><span class="value value-blue">${cnt} / 8</span></div>
          <div class="calc-row"><span class="label">المجموع المدفوع</span><span class="value value-green">${fmt(paid)} د.ع</span></div>
          <div class="calc-row"><span class="label">المتبقي</span><span class="value value-red">${fmt(r)} د.ع</span></div>
          <div class="progress-bar-wrap" style="margin-top:10px">
            <div class="progress-bar-fill" style="width:${pct}%"></div>
          </div>
        </div>
        <p class="section-title"><i class="fas fa-coins"></i> سجل الأقساط الثمانية</p>
        <div class="installment-grid">${instGrid}</div>
        ${siblingsHtml}
        ${notesHtml}
      </div>
    </div>`);
  document.getElementById('modal-root').querySelectorAll('[data-action="close-modal"]')
    .forEach(b => b.addEventListener('click', closeModal));
}

function openStudentModal(editId) {
  sfEditId   = editId;
  const s    = editId ? students.find(x => x.id === editId) : null;
  sfSiblings = s ? [...(s.siblings || [])] : [];

  const firstGrade = getGrades()[0] || '';
  const editGrade  = s?.grade || firstGrade;

  openModal(`
    <div class="modal-overlay" style="display:flex">
      <div class="modal">
        <div class="modal-header">
          <span class="modal-title">${editId ? 'تعديل بيانات الطالب' : 'تسجيل طالب جديد'}</span>
          <button class="modal-close" data-action="close-modal"><i class="fas fa-times"></i></button>
        </div>
        <form id="student-form">

          <div class="form-row">
            <div class="form-group">
              <label>القيد</label>
              <input type="text" id="sf-code" value="${esc(s?.code || '')}" placeholder="مثال: 165ق2">
            </div>
            <div class="form-group">
              <label>الصف</label>
              <select id="sf-grade">
                <option value="">اختر الصف</option>${gradeOpts(editGrade)}
              </select>
            </div>
            <div class="form-group">
              <label>الشعبة</label>
              <select id="sf-section">
                ${sectionOpts(editGrade, s?.section || '')}
              </select>
            </div>
          </div>

          <div class="form-group">
            <label>اسم الطالب <span style="color:var(--red-light)">*</span></label>
            <input type="text" id="sf-firstname" value="${esc(s?.firstName || (s?.fullName?.split(' ')[0] || ''))}" placeholder="الاسم الأول للطالب" required>
          </div>
          <div class="form-group">
            <label>اسم الأب والجد <span style="color:var(--red-light)">*</span></label>
            <input type="text" id="sf-fathername" value="${esc(s?.fatherName || (s?.fullName?.split(' ').slice(1).join(' ') || ''))}" placeholder="اسم الأب والجد (اللقب)" required>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label>رقم الموبايل</label>
              <input type="tel" id="sf-mobile" value="${esc(s?.mobile || '')}" placeholder="07xxxxxxxxx" dir="ltr">
            </div>
            <div class="form-group">
              <label>تاريخ المباشرة</label>
              <input type="date" id="sf-enroll" value="${s?.enrollDate || today()}">
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label>عنوان السكن / رمز المنطقة</label>
              <input type="text" id="sf-address" value="${esc(s?.address || '')}" placeholder="المنطقة أو الرمز البريدي">
            </div>
            <div class="form-group">
              <label>خط النقل / اسم السائق</label>
              <input type="text" id="sf-driver" value="${esc(s?.driverName || '')}" placeholder="اسم السائق أو الخط">
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label>المبلغ الكلي (د.ع)</label>
              <input type="number" id="sf-fee" value="${s?.totalFee ?? ''}" placeholder="0" min="0">
            </div>
            <div class="form-group">
              <label>قيمة القسط الواحد (تلقائي)</label>
              <input type="number" id="sf-inst-amt" value="${s?.installmentAmount ?? (s?.totalFee ? Math.round(s.totalFee/8) : '')}" placeholder="يُحسب تلقائياً" min="0" readonly>
            </div>
          </div>

          <div class="form-group">
            <label>الحالة الاجتماعية</label>
            <input type="text" id="sf-social" value="${esc(s?.socialStatus || '')}" placeholder="مثال: يتيم / ذوي احتياجات...">
          </div>
          <div class="form-group">
            <label>ملاحظات</label>
            <input type="text" id="sf-notes" value="${esc(s?.notes || '')}" placeholder="أي ملاحظات إضافية...">
          </div>

          <p class="section-title" style="margin-top:18px"><i class="fas fa-users"></i> الإخوة في المدرسة</p>
          <div id="sibling-list"></div>
          <div class="inner-panel" style="margin-bottom:8px">
            <div style="font-size:.82rem;color:var(--text-muted);margin-bottom:10px">
              إضافة أخ / أخت — يُضاف اسم الأب والجد تلقائياً
            </div>
            <div class="form-group" style="margin-bottom:8px">
              <input type="text" id="sib-firstname" placeholder="الاسم الأول للأخ / الأخت">
            </div>
            <div class="form-row">
              <div class="form-group" style="margin-bottom:0">
                <select id="sib-grade">${gradeOpts(firstGrade)}</select>
              </div>
              <div class="form-group" style="margin-bottom:0">
                <select id="sib-section">${sectionOpts(firstGrade, '')}</select>
              </div>
              <div class="form-group" style="margin-bottom:0">
                <input type="text" id="sib-code" placeholder="القيد (اختياري)">
              </div>
            </div>
            <button type="button" class="btn btn-secondary"
              style="margin-top:10px;width:auto;padding:8px 16px" data-action="add-sibling">
              <i class="fas fa-plus"></i> إضافة
            </button>
          </div>

          <button type="submit" class="btn btn-primary" style="margin-top:8px">
            <i class="fas fa-save"></i> ${editId ? 'حفظ التعديلات' : 'تسجيل الطالب'}
          </button>
          <button type="button" class="btn btn-secondary" data-action="close-modal">إلغاء</button>
        </form>
      </div>
    </div>`);

  const root = document.getElementById('modal-root');
  renderSiblingList();

  root.querySelectorAll('[data-action="close-modal"]').forEach(b => b.addEventListener('click', closeModal));

  const feeInput  = root.querySelector('#sf-fee');
  const instInput = root.querySelector('#sf-inst-amt');
  feeInput.addEventListener('input', () => {
    const fee = parseFloat(feeInput.value) || 0;
    instInput.value = fee > 0 ? Math.round(fee / 8) : '';
  });

  const gradeSelect = root.querySelector('#sf-grade');
  const sectionSelect = root.querySelector('#sf-section');
  gradeSelect.addEventListener('change', () => {
    sectionSelect.innerHTML = sectionOpts(gradeSelect.value, '');
  });

  const sibGradeSelect = root.querySelector('#sib-grade');
  const sibSectionSelect = root.querySelector('#sib-section');
  sibGradeSelect.addEventListener('change', () => {
    sibSectionSelect.innerHTML = sectionOpts(sibGradeSelect.value, '');
  });

  root.querySelector('[data-action="add-sibling"]')?.addEventListener('click', () => {
    const firstName = root.querySelector('#sib-firstname').value.trim();
    if (!firstName) return;
    const fatherName = root.querySelector('#sf-fathername').value.trim();
    const fullSibName = fatherName ? `${firstName} ${fatherName}` : firstName;
    sfSiblings.push({
      name:    fullSibName,
      grade:   root.querySelector('#sib-grade').value || (getGrades()[0] || ''),
      section: root.querySelector('#sib-section').value || '',
      code:    root.querySelector('#sib-code').value.trim(),
    });
    root.querySelector('#sib-firstname').value = '';
    root.querySelector('#sib-code').value = '';
    renderSiblingList();
  });

  root.querySelector('#sibling-list')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-action="remove-sibling"]');
    if (!btn) return;
    sfSiblings.splice(Number(btn.dataset.idx), 1);
    renderSiblingList();
  });

  root.querySelector('#student-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const firstName  = root.querySelector('#sf-firstname').value.trim();
    const fatherName = root.querySelector('#sf-fathername').value.trim();
    if (!firstName || !fatherName) { alert('يرجى إدخال اسم الطالب واسم الأب والجد'); return; }
    const fullName = `${firstName} ${fatherName}`;
    const existing = sfEditId ? students.find(s => s.id === sfEditId) : null;
    const data = {
      id:                sfEditId ?? Date.now(),
      serial:            existing?.serial ?? (students.length + 1),
      code:              root.querySelector('#sf-code').value.trim(),
      firstName,
      fatherName,
      fullName,
      mobile:            root.querySelector('#sf-mobile').value.trim(),
      grade:             root.querySelector('#sf-grade').value || (getGrades()[0] || ''),
      section:           root.querySelector('#sf-section').value || '',
      address:           root.querySelector('#sf-address').value.trim(),
      driverName:        root.querySelector('#sf-driver').value.trim(),
      totalFee:          parseFloat(root.querySelector('#sf-fee').value) || 0,
      installmentAmount: parseFloat(root.querySelector('#sf-inst-amt').value) || 0,
      installments:      existing?.installments ?? emptyInst(),
      siblings:          [...sfSiblings],
      notes:             root.querySelector('#sf-notes').value.trim(),
      enrollDate:        root.querySelector('#sf-enroll').value || today(),
      socialStatus:      root.querySelector('#sf-social').value.trim(),
    };
    if (sfEditId) saveStudents(students.map(s => s.id === sfEditId ? data : s));
    else saveStudents([...students, data]);
    closeModal();
    refresh();
  });
}

function renderSiblingList() {
  const div = document.getElementById('sibling-list');
  if (!div) return;
  div.innerHTML = sfSiblings.map((sib, i) => `
    <div class="sibling-item">
      <span class="sib-name">${esc(sib.name)}</span>
      <span class="sib-meta">${esc(sib.grade)}${sib.section ? ' / '+esc(sib.section) : ''}</span>
      ${sib.code ? `<span class="badge badge-blue" style="margin-right:4px">${esc(sib.code)}</span>` : ''}
      <button type="button" class="btn btn-sm btn-delete" style="padding:3px 8px"
        data-action="remove-sibling" data-idx="${i}"><i class="fas fa-times"></i></button>
    </div>`).join('');
}

/* ================================================================
   TAB 2 — RECEIVE / POS
   ================================================================ */
function getFamilyMembers(student) {
  const fn = getStudentFatherName(student);
  if (!fn) return [student];
  return students.filter(s => {
    const sfn = getStudentFatherName(s);
    return sfn && sfn === fn;
  });
}

function renderReceiveTab() {
  const rcvStudent = rcvStudentId ? students.find(s => s.id === rcvStudentId) : null;
  const family = rcvStudent ? getFamilyMembers(rcvStudent) : [];
  const activeStudent = rcvFamilyId ? students.find(s => s.id === rcvFamilyId) : rcvStudent;

  let familyHtml = '', infoHtml = '', gridHtml = '';

  if (rcvStudent && family.length > 1) {
    familyHtml = `
      <p class="section-title"><i class="fas fa-home"></i> عرض الأسرة (${family.length} طلاب)</p>
      ${family.map(m => {
        const mpaid = totalPaid(m), mr = remAmt(m), mpct = m.totalFee > 0 ? Math.min(100, Math.round((mpaid/m.totalFee)*100)) : 0;
        const isSel = m.id === (rcvFamilyId || rcvStudentId);
        return `<div class="family-member-card${isSel?' selected':''}" data-action="pick-family" data-id="${m.id}">
          <div class="fmc-header">
            <span class="fmc-name">${esc(getStudentName(m))}</span>
            ${m.totalFee > 0 ? (mr <= 0 ? `<span class="badge badge-green">مكتمل</span>` : `<span class="badge badge-${mpct>=50?'amber':'red'}">${mpct}%</span>`) : ''}
          </div>
          <div class="fmc-meta">
            <span class="badge badge-blue">${esc(m.code) || '—'}</span>
            <span style="font-size:.82rem;color:var(--text-secondary)">${esc(m.grade)}${m.section?' / '+esc(m.section):''}</span>
            ${m.totalFee > 0 ? `<span style="font-size:.82rem;color:var(--red-light)">المتبقي: ${fmt(mr)} د.ع</span>` : ''}
          </div>
        </div>`;
      }).join('')}`;
  }

  if (activeStudent) {
    const paid = totalPaid(activeStudent), r = remAmt(activeStudent), cnt = paidCount(activeStudent);
    const pct  = activeStudent.totalFee > 0 ? Math.min(100,(paid/activeStudent.totalFee)*100) : 0;
    infoHtml = `
      <div class="inner-panel" style="border-color:rgba(59,130,246,0.3)">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <span style="font-weight:700;color:var(--accent-light)">${esc(getStudentName(activeStudent))}</span>
          <span class="badge badge-blue">${esc(activeStudent.grade)}${activeStudent.section?' / '+esc(activeStudent.section):''}</span>
        </div>
        <div class="calc-row"><span class="label">المبلغ الكلي</span><span class="value value-blue">${fmt(activeStudent.totalFee)} د.ع</span></div>
        <div class="calc-row"><span class="label">عدد الأقساط المدفوعة</span><span class="value value-blue">${cnt} / 8</span></div>
        <div class="calc-row"><span class="label">إجمالي المدفوع</span><span class="value value-green">${fmt(paid)} د.ع</span></div>
        <div class="calc-row">
          <span class="label">المتبقي بالذمة</span>
          <span class="value value-red">${r > 0 ? fmt(r)+' د.ع' : '<span class="badge badge-green">مكتمل الدفع</span>'}</span>
        </div>
        ${activeStudent.totalFee > 0 ? `<div class="progress-bar-wrap"><div class="progress-bar-fill" style="width:${pct}%"></div></div>` : ''}
      </div>`;

    gridHtml = `
      <div class="installment-grid" style="margin-bottom:14px">
        ${activeStudent.installments.map((slot,i) => `
          <div class="installment-item${slot?' paid':''}${rcvInstNum===i+1?' active-inst':''}"
            style="${rcvInstNum===i+1?'border:1px solid var(--accent);background:rgba(59,130,246,.1);':''} cursor:pointer"
            data-action="pick-inst" data-num="${i+1}">
            <div class="inst-label">القسط ${i+1} ${rcvInstNum===i+1?'◀':''}</div>
            ${slot
              ? `<div class="inst-amount">${fmt(slot.amount)}</div><div class="inst-date">${slot.date}</div>`
              : `<div class="inst-amount" style="color:var(--text-muted)">—</div>`
            }
          </div>`).join('')}
      </div>`;
  }

  const instOpts = Array.from({length:8}, (_,i) => {
    const slot = activeStudent?.installments[i];
    return `<option value="${i+1}"${rcvInstNum===i+1?' selected':''}>${'القسط'} ${i+1}${slot?` ✓ (${fmt(slot.amount)})`:''}
    </option>`;
  }).join('');

  const allPay = [];
  students.forEach(s => s.installments.forEach((sl,i) => {
    if (sl) allPay.push({name:getStudentName(s),grade:s.grade,date:sl.date,amount:sl.amount,num:i+1});
  }));
  allPay.sort((a,b) => b.date.localeCompare(a.date));
  const recentRows = allPay.slice(0,25).map(p => `
    <tr>
      <td data-label="التاريخ">${p.date}</td>
      <td data-label="اسم الطالب" style="font-weight:600">${esc(p.name)}</td>
      <td data-label="الصف" style="color:var(--text-secondary);font-size:.85rem">${esc(p.grade)}</td>
      <td data-label="القسط"><span class="badge badge-blue">#${p.num}</span></td>
      <td data-label="المبلغ" style="color:var(--green-light);font-weight:700">${fmt(p.amount)} د.ع</td>
    </tr>`).join('');

  return `
    <div class="card">
      <div class="card-title"><i class="fas fa-hand-holding-usd"></i> نقطة استلام الأقساط</div>
      <div id="rcv-success" style="display:none;background:var(--green-glow);border:1px solid rgba(16,185,129,.4);
        border-radius:10px;padding:12px 16px;margin-bottom:16px;color:var(--green-light);font-weight:600;font-size:.9rem"></div>
      <form id="rcv-form">
        <div class="form-group">
          <label>البحث برقم القيد أو الاسم أو الموبايل</label>
          <div class="autocomplete-wrapper">
            <input type="text" id="rcv-query" value="${esc(rcvQuery)}"
              placeholder="أدخل رقم القيد أو الاسم للبحث السريع..." autocomplete="off">
            <ul class="autocomplete-list" id="rcv-list" style="display:none"></ul>
          </div>
        </div>

        ${familyHtml}
        ${infoHtml}
        ${gridHtml}

        ${activeStudent ? `
        <div class="form-row">
          <div class="form-group">
            <label>رقم القسط</label>
            <select id="rcv-inst-num">${instOpts}</select>
          </div>
          <div class="form-group">
            <label>المبلغ المستلم (د.ع)</label>
            <input type="number" id="rcv-amount"
              value="${activeStudent.installmentAmount || ''}"
              placeholder="0" min="0">
          </div>
          <div class="form-group">
            <label>التاريخ</label>
            <input type="date" id="rcv-date" value="${today()}">
          </div>
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" id="rcv-submit" class="btn btn-primary" style="flex:2">
            <i class="fas fa-check"></i> تسجيل القسط ${rcvInstNum}
          </button>
          <button type="button" id="rcv-print-btn" class="btn btn-success" style="flex:1;margin-top:4px" data-action="print-last-receipt">
            <i class="fas fa-print"></i> طباعة
          </button>
        </div>` : `
        <div class="empty-state" style="padding:24px 0">
          <i class="fas fa-search"></i><p>ابحث عن طالب لعرض بياناته ودفع الأقساط</p>
        </div>`}
      </form>
    </div>

    ${allPay.length > 0 ? `
    <div class="card">
      <div class="card-title"><i class="fas fa-history"></i> آخر المدفوعات</div>
      <div class="table-wrap"><table>
        <thead><tr><th>التاريخ</th><th>اسم الطالب</th><th>الصف</th><th>القسط</th><th>المبلغ</th></tr></thead>
        <tbody>${recentRows}</tbody>
      </table></div>
    </div>` : ''}`;
}

/* ================================================================
   TAB 3 — END OF DAY
   ================================================================ */
function renderEodTab() {
  const sorted = [...eodRecords].sort((a,b) => (b.date || '').localeCompare(a.date || ''));
  const todayRec = eodRecords.find(r => r.date === today());

  const rows = sorted.slice(0,30).map(r => `
    <tr>
      <td data-label="التاريخ" style="font-weight:600;color:var(--accent-light)">${r.date}</td>
      <td data-label="الملاحظات" style="white-space:pre-wrap">${esc(r.notes) || '<span style="color:var(--text-muted)">—</span>'}</td>
      <td data-label="">
        <button class="btn btn-sm btn-delete" data-action="del-eod" data-id="${r.id}"><i class="fas fa-trash"></i></button>
      </td>
    </tr>`).join('');

  return `
    <div class="card">
      <div class="card-title"><i class="fas fa-calendar-check"></i> ملاحظات نهاية اليوم</div>
      <form id="eod-note-form">
        <div class="form-row">
          <div class="form-group" style="flex:0 0 160px">
            <label>التاريخ</label>
            <input type="date" id="eod-date" value="${today()}">
          </div>
          <div class="form-group" style="flex:1">
            <label>الملاحظات</label>
            <textarea id="eod-notes" rows="3" style="resize:vertical" placeholder="سجّل ملاحظات اليوم...">${esc(todayRec?.notes || '')}</textarea>
          </div>
        </div>
        <button type="submit" class="btn btn-primary" style="margin-top:4px">
          <i class="fas fa-save"></i> حفظ ملاحظات اليوم
        </button>
      </form>
    </div>

    ${sorted.length > 0 ? `
    <div class="card">
      <div class="card-title"><i class="fas fa-history"></i> السجل السابق</div>
      <div class="table-wrap"><table>
        <thead><tr><th>التاريخ</th><th>الملاحظات</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>` : ''}`;
}

/* ================================================================
   TAB 4 — STAFF
   ================================================================ */
function renderStaffTab() {
  const isAdmin    = staffSubTab === 'admin';
  const list       = isAdmin ? staff : teachers;
  const emptyLabel = isAdmin ? 'لا يوجد موظفون إداريون' : 'لا يوجد مدرسون';

  const rows = list.map(p => {
    const base = p.baseSalary || 0;
    const total = (p.monthlyData || []).reduce((a,m) => a + mTotal(base,m), 0);
    return `<tr>
      <td data-label="الاسم" style="font-weight:600">${esc(p.name)}</td>
      <td data-label="المنصب"><span class="badge badge-blue">${esc(p.role || p.subject || '—')}</span></td>
      <td data-label="الراتب الأساسي" style="color:var(--accent-light)">${fmt(base)} د.ع</td>
      <td data-label="سنوات الخدمة">${yearsService(p.hireYear)} سنة</td>
      <td data-label="إجمالي الرواتب" style="color:var(--green-light);font-weight:700">${fmt(total)} د.ع</td>
      <td data-label="">
        <div class="action-btns">
          <button class="btn btn-sm btn-view" data-action="${isAdmin?'view-staff':'view-teacher'}" data-id="${p.id}"><i class="fas fa-eye"></i></button>
          <button class="btn btn-sm btn-edit" data-action="${isAdmin?'edit-staff':'edit-teacher'}" data-id="${p.id}"><i class="fas fa-pen"></i></button>
          <button class="btn btn-sm btn-delete" data-action="${isAdmin?'del-staff':'del-teacher'}" data-id="${p.id}"><i class="fas fa-trash"></i></button>
        </div>
      </td>
    </tr>`;
  }).join('');

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <div class="card-title" style="margin:0"><i class="fas fa-user-tie"></i> ${isAdmin ? 'الموظفون الإداريون' : 'المدرسون'}</div>
        <button class="btn btn-sm btn-primary" style="width:auto"
          data-action="${isAdmin?'open-add-staff':'open-add-teacher'}">
          <i class="fas fa-plus"></i> إضافة
        </button>
      </div>
      <div class="sub-tabs">
        <button class="sub-tab${isAdmin?' active':''}" data-action="subtab-admin">الإداريون (${staff.length})</button>
        <button class="sub-tab${!isAdmin?' active':''}" data-action="subtab-teachers">المدرسون (${teachers.length})</button>
      </div>
      ${list.length > 0 ? `
      <div class="table-wrap"><table>
        <thead><tr><th>الاسم</th><th>المنصب</th><th>الراتب الأساسي</th><th>سنوات الخدمة</th><th>إجمالي الرواتب</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>` : `<div class="empty-state"><i class="fas fa-user-slash"></i><p>${emptyLabel}</p></div>`}
    </div>`;
}

function openStaffModal(editId, isTeacher) {
  const list = isTeacher ? teachers : staff;
  const p = editId ? list.find(x => x.id === editId) : null;
  const title = isTeacher ? (editId ? 'تعديل مدرس' : 'إضافة مدرس') : (editId ? 'تعديل موظف' : 'إضافة موظف إداري');

  openModal(`
    <div class="modal-overlay" style="display:flex">
      <div class="modal">
        <div class="modal-header">
          <span class="modal-title">${title}</span>
          <button class="modal-close" data-action="close-modal"><i class="fas fa-times"></i></button>
        </div>
        <form id="person-form">
          <div class="form-group">
            <label>الاسم الكامل *</label>
            <input type="text" id="pf-name" value="${esc(p?.name || '')}" required>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>${isTeacher ? 'المادة / التخصص' : 'المنصب'}</label>
              ${isTeacher
                ? `<input type="text" id="pf-role" value="${esc(p?.subject || '')}" placeholder="مثال: رياضيات">`
                : `<select id="pf-role">${roleOpts(p?.role || STAFF_ROLES[0])}</select>`}
            </div>
            <div class="form-group">
              <label>الراتب الأساسي (د.ع)</label>
              <input type="number" id="pf-salary" value="${p?.baseSalary ?? ''}" min="0" placeholder="0">
            </div>
          </div>
          <div class="form-group">
            <label>سنة التعيين</label>
            <input type="number" id="pf-hire" value="${p?.hireYear ?? new Date().getFullYear()}" min="1990" max="${new Date().getFullYear()}">
          </div>
          <button type="submit" class="btn btn-primary"><i class="fas fa-save"></i> حفظ</button>
          <button type="button" class="btn btn-secondary" data-action="close-modal">إلغاء</button>
        </form>
      </div>
    </div>`);

  const root = document.getElementById('modal-root');
  root.querySelectorAll('[data-action="close-modal"]').forEach(b => b.addEventListener('click', closeModal));
  root.querySelector('#person-form').addEventListener('submit', e => {
    e.preventDefault();
    const name = root.querySelector('#pf-name').value.trim();
    if (!name) return;
    const data = {
      id:         editId ?? Date.now(),
      name,
      role:       !isTeacher ? root.querySelector('#pf-role').value : undefined,
      subject:    isTeacher ? root.querySelector('#pf-role').value.trim() : undefined,
      baseSalary: parseFloat(root.querySelector('#pf-salary').value) || 0,
      hireYear:   parseInt(root.querySelector('#pf-hire').value) || new Date().getFullYear(),
      monthlyData: p?.monthlyData ?? makeMonthly(),
    };
    if (isTeacher) {
      if (editId) saveTeachers(teachers.map(x => x.id === editId ? data : x));
      else saveTeachers([...teachers, data]);
    } else {
      if (editId) saveStaff(staff.map(x => x.id === editId ? data : x));
      else saveStaff([...staff, data]);
    }
    closeModal();
    refresh();
  });
}

/* ================================================================
   TAB 5 — EXPENSES
   ================================================================ */
function renderExpensesTab() {
  const filtered = expenses
    .filter(e => !expSearch || (e.description||'').includes(expSearch) || (e.category||'').includes(expSearch))
    .sort((a,b) => (b.date||'').localeCompare(a.date||''));

  const total = filtered.reduce((a,e) => a + (e.amount||0), 0);

  const rows = filtered.map(e => `
    <tr>
      <td data-label="التاريخ">${e.date}</td>
      <td data-label="الفئة"><span class="badge badge-amber">${esc(e.category)}</span></td>
      <td data-label="الوصف">${esc(e.description) || '—'}</td>
      <td data-label="المبلغ" style="color:var(--amber-light);font-weight:700">${fmt(e.amount)} د.ع</td>
      <td data-label="">
        <div class="action-btns">
          <button class="btn btn-sm btn-edit"   data-action="edit-expense"   data-id="${e.id}"><i class="fas fa-pen"></i></button>
          <button class="btn btn-sm btn-delete" data-action="del-expense"    data-id="${e.id}"><i class="fas fa-trash"></i></button>
        </div>
      </td>
    </tr>`).join('');

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <div class="card-title" style="margin:0"><i class="fas fa-receipt"></i> المصاريف</div>
        <button class="btn btn-sm btn-primary" style="width:auto" data-action="open-add-expense">
          <i class="fas fa-plus"></i> إضافة
        </button>
      </div>
      <div class="search-bar">
        <input type="text" id="exp-search" placeholder="بحث بالوصف أو الفئة..." value="${esc(expSearch)}">
      </div>
      <div class="stats-grid" style="grid-template-columns:repeat(2,1fr);margin-bottom:16px">
        <div class="stat-card amber">
          <div class="stat-icon"><i class="fas fa-receipt"></i></div>
          <div class="stat-label">عدد المصاريف</div>
          <div class="stat-value">${filtered.length}</div>
        </div>
        <div class="stat-card red">
          <div class="stat-icon"><i class="fas fa-coins"></i></div>
          <div class="stat-label">إجمالي المصاريف</div>
          <div class="stat-value">${fmt(total)}</div>
        </div>
      </div>
      ${filtered.length > 0
        ? `<div class="table-wrap"><table>
            <thead><tr><th>التاريخ</th><th>الفئة</th><th>الوصف</th><th>المبلغ</th><th></th></tr></thead>
            <tbody>${rows}</tbody>
           </table></div>`
        : `<div class="empty-state"><i class="fas fa-receipt"></i><p>لا توجد مصاريف مسجلة</p></div>`}
    </div>`;
}

function openExpenseModal(editId) {
  const e = editId ? expenses.find(x => x.id === editId) : null;
  openModal(`
    <div class="modal-overlay" style="display:flex">
      <div class="modal">
        <div class="modal-header">
          <span class="modal-title">${editId ? 'تعديل المصروف' : 'إضافة مصروف جديد'}</span>
          <button class="modal-close" data-action="close-modal"><i class="fas fa-times"></i></button>
        </div>
        <form id="expense-form">
          <div class="form-row">
            <div class="form-group">
              <label>التاريخ</label>
              <input type="date" id="ef-date" value="${e?.date || today()}">
            </div>
            <div class="form-group">
              <label>الفئة</label>
              <select id="ef-cat">${catOpts(e?.category || EXPENSE_CATS[0])}</select>
            </div>
          </div>
          <div class="form-group">
            <label>الوصف</label>
            <input type="text" id="ef-desc" value="${esc(e?.description || '')}" placeholder="وصف المصروف">
          </div>
          <div class="form-group">
            <label>المبلغ (د.ع) *</label>
            <input type="number" id="ef-amount" value="${e?.amount ?? ''}" min="0" placeholder="0" required>
          </div>
          <button type="submit" class="btn btn-primary"><i class="fas fa-save"></i> حفظ</button>
          <button type="button" class="btn btn-secondary" data-action="close-modal">إلغاء</button>
        </form>
      </div>
    </div>`);

  const root = document.getElementById('modal-root');
  root.querySelectorAll('[data-action="close-modal"]').forEach(b => b.addEventListener('click', closeModal));
  root.querySelector('#expense-form').addEventListener('submit', ev => {
    ev.preventDefault();
    const amt = parseFloat(root.querySelector('#ef-amount').value);
    if (!amt || amt <= 0) return;
    const data = {
      id:          editId ?? Date.now(),
      date:        root.querySelector('#ef-date').value,
      category:    root.querySelector('#ef-cat').value,
      description: root.querySelector('#ef-desc').value.trim(),
      amount:      amt,
    };
    if (editId) saveExpenses(expenses.map(x => x.id === editId ? data : x));
    else saveExpenses([...expenses, data]);
    closeModal();
    refresh();
  });
}

/* ================================================================
   TAB 6 — DASHBOARD
   ================================================================ */
function renderDashboardTab() {
  const totalStudents = students.length;
  const totalFees   = students.reduce((a,s) => a + (s.totalFee||0), 0);
  const totalPaidAmt = students.reduce((a,s) => a + totalPaid(s), 0);
  const totalRem    = students.reduce((a,s) => a + remAmt(s), 0);
  const completed   = students.filter(s => s.totalFee > 0 && remAmt(s) <= 0).length;
  const totalExp    = expenses.reduce((a,e) => a + (e.amount||0), 0);
  const netIncome   = totalPaidAmt - totalExp;

  const byGrade = {};
  getGrades().forEach(g => { byGrade[g] = students.filter(s => s.grade === g).length; });

  const gradeRows = Object.entries(byGrade)
    .filter(([,c]) => c > 0)
    .map(([g,c]) => `
      <div class="calc-row">
        <span class="label">${esc(g)}</span>
        <span class="value value-blue">${c} طالب</span>
      </div>`).join('');

  const expByCat = {};
  expenses.forEach(e => { expByCat[e.category] = (expByCat[e.category]||0) + e.amount; });
  const expRows = Object.entries(expByCat)
    .sort((a,b) => b[1]-a[1])
    .map(([c,a]) => `
      <div class="calc-row">
        <span class="label">${esc(c)}</span>
        <span class="value value-amber">${fmt(a)} د.ع</span>
      </div>`).join('');

  return `
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-pie"></i> الإحصاءات العامة</div>
      <div class="stats-grid">
        <div class="stat-card blue">
          <div class="stat-icon"><i class="fas fa-users"></i></div>
          <div class="stat-label">إجمالي الطلاب</div>
          <div class="stat-value">${totalStudents}</div>
        </div>
        <div class="stat-card green">
          <div class="stat-icon"><i class="fas fa-check-circle"></i></div>
          <div class="stat-label">مكتملو الدفع</div>
          <div class="stat-value">${completed}</div>
        </div>
        <div class="stat-card amber">
          <div class="stat-icon"><i class="fas fa-coins"></i></div>
          <div class="stat-label">إجمالي الرسوم</div>
          <div class="stat-value">${fmt(totalFees)}</div>
        </div>
        <div class="stat-card green">
          <div class="stat-icon"><i class="fas fa-money-bill-wave"></i></div>
          <div class="stat-label">المبلغ المحصّل</div>
          <div class="stat-value">${fmt(totalPaidAmt)}</div>
        </div>
        <div class="stat-card red">
          <div class="stat-icon"><i class="fas fa-exclamation-circle"></i></div>
          <div class="stat-label">المبالغ المتبقية</div>
          <div class="stat-value">${fmt(totalRem)}</div>
        </div>
        <div class="stat-card purple">
          <div class="stat-icon"><i class="fas fa-chart-line"></i></div>
          <div class="stat-label">صافي الإيرادات</div>
          <div class="stat-value">${fmt(netIncome)}</div>
        </div>
      </div>
    </div>

    ${gradeRows ? `
    <div class="card">
      <div class="card-title"><i class="fas fa-layer-group"></i> توزيع الطلاب بالصفوف</div>
      <div class="inner-panel">${gradeRows}</div>
    </div>` : ''}

    ${expRows ? `
    <div class="card">
      <div class="card-title"><i class="fas fa-receipt"></i> المصاريف حسب الفئة</div>
      <div class="inner-panel">${expRows}</div>
    </div>` : ''}

    <div class="card">
      <div class="card-title"><i class="fas fa-users"></i> الكوادر</div>
      <div class="stats-grid" style="grid-template-columns:repeat(2,1fr)">
        <div class="stat-card blue">
          <div class="stat-icon"><i class="fas fa-user-tie"></i></div>
          <div class="stat-label">الموظفون الإداريون</div>
          <div class="stat-value">${staff.length}</div>
        </div>
        <div class="stat-card purple">
          <div class="stat-icon"><i class="fas fa-chalkboard-teacher"></i></div>
          <div class="stat-label">المدرسون</div>
          <div class="stat-value">${teachers.length}</div>
        </div>
      </div>
    </div>`;
}

/* ================================================================
   EVENT ATTACHMENT
   ================================================================ */
function attachTabEvents(id, el) {

  if (id === 'tab-students') {
    el.querySelector('#stud-search')?.addEventListener('input', e => { studSearch = e.target.value; refresh(); });
    el.querySelector('#stud-grade')?.addEventListener('change', e => { studGrade  = e.target.value; refresh(); });
    el.addEventListener('click', e => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action, bid = Number(btn.dataset.id);
      if      (action === 'open-add-student') openStudentModal(null);
      else if (action === 'view-student')     openStudentDetail(bid);
      else if (action === 'edit-student')     openStudentModal(bid);
      else if (action === 'del-student') {
        if (confirm('هل أنت متأكد من حذف هذا الطالب نهائياً؟')) { saveStudents(students.filter(s => s.id !== bid)); refresh(); }
      }
    });
  }

  else if (id === 'tab-receive') {
    const qInput = el.querySelector('#rcv-query');
    const list   = el.querySelector('#rcv-list');

    qInput?.addEventListener('input', e => {
      rcvQuery = e.target.value;
      const q  = rcvQuery.trim();
      if (!q) { list.style.display = 'none'; return; }
      const hits = students.filter(s =>
        (s.code||'').includes(q) || getStudentName(s).includes(q) || (s.mobile||'').includes(q)
      ).slice(0,8);
      if (!hits.length) { list.style.display = 'none'; return; }
      list.innerHTML = hits.map(s =>
        `<li data-action="pick-student" data-id="${s.id}">
          <strong>${esc(getStudentName(s))}</strong>
          <span style="color:var(--text-muted);font-size:.8rem;margin-right:8px">${esc(s.code)} — ${esc(s.grade)}</span>
        </li>`).join('');
      list.style.display = 'block';
    });

    qInput?.addEventListener('blur', () => { setTimeout(() => { if(list) list.style.display='none'; }, 200); });

    list?.addEventListener('mousedown', e => {
      const li = e.target.closest('[data-action="pick-student"]');
      if (!li) return;
      const s = students.find(x => x.id === Number(li.dataset.id));
      if (!s) return;
      rcvStudentId = s.id;
      rcvFamilyId  = s.id;
      rcvQuery     = getStudentName(s);
      const first  = s.installments.findIndex(sl => sl === null);
      rcvInstNum   = first === -1 ? 1 : first + 1;
      list.style.display = 'none';
      refresh();
    });

    el.addEventListener('click', e => {
      const familyBtn = e.target.closest('[data-action="pick-family"]');
      if (familyBtn) {
        rcvFamilyId = Number(familyBtn.dataset.id);
        const s = students.find(x => x.id === rcvFamilyId);
        if (s) {
          const first = s.installments.findIndex(sl => sl === null);
          rcvInstNum = first === -1 ? 1 : first + 1;
        }
        refresh();
        return;
      }

      const instBtn = e.target.closest('[data-action="pick-inst"]');
      if (instBtn) {
        rcvInstNum = Number(instBtn.dataset.num);
        el.querySelectorAll('.installment-item').forEach((item,i) => {
          const sel = (i+1) === rcvInstNum;
          item.style.border     = sel ? '1px solid var(--accent)' : '';
          item.style.background = sel ? 'rgba(59,130,246,.1)' : '';
          item.querySelector('.inst-label').textContent = `القسط ${i+1} ${sel?'◀':''}`;
        });
        const selEl = el.querySelector('#rcv-inst-num');
        if (selEl) selEl.value = rcvInstNum;
        const sub = el.querySelector('#rcv-submit');
        if (sub) sub.innerHTML = `<i class="fas fa-check"></i> تسجيل القسط ${rcvInstNum}`;
        return;
      }

      const printBtn = e.target.closest('[data-action="print-last-receipt"]');
      if (printBtn) {
        const activeS = rcvFamilyId ? students.find(x => x.id === rcvFamilyId) : (rcvStudentId ? students.find(x => x.id === rcvStudentId) : null);
        if (!activeS) return;
        const slot = activeS.installments[rcvInstNum - 1];
        printReceipt({
          studentName: getStudentName(activeS),
          grade:    activeS.grade,
          section:  activeS.section || '',
          code:     activeS.code || '',
          instNum:  rcvInstNum,
          amount:   slot ? slot.amount : (parseFloat(el.querySelector('#rcv-amount')?.value) || 0),
          date:     slot ? slot.date : today(),
          schoolName:   getSchoolName(),
          academicYear: getAcademicYear(),
        });
        return;
      }
    });

    el.querySelector('#rcv-inst-num')?.addEventListener('change', e => { rcvInstNum = Number(e.target.value); });

    el.querySelector('#rcv-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const activeS = rcvFamilyId ? students.find(x => x.id === rcvFamilyId) : (rcvStudentId ? students.find(x => x.id === rcvStudentId) : null);
      if (!activeS) { alert('يرجى اختيار الطالب أولاً'); return; }
      const amt = parseFloat(el.querySelector('#rcv-amount').value);
      if (!amt || amt <= 0) { alert('يرجى إدخال مبلغ صحيح'); return; }
      const idx = rcvInstNum - 1;
      if (activeS.installments[idx] !== null) {
        if (!confirm(`القسط رقم ${rcvInstNum} مسجل مسبقاً بمبلغ ${fmt(activeS.installments[idx].amount)} د.ع. هل تريد استبداله؟`)) return;
      }
      const newInst = [...activeS.installments];
      newInst[idx]  = { date: el.querySelector('#rcv-date').value, amount: amt };
      const updated = { ...activeS, installments: newInst };
      saveStudents(students.map(x => x.id === activeS.id ? updated : x));
      rcvFamilyId = updated.id;

      const sDiv = el.querySelector('#rcv-success');
      if (sDiv) {
        sDiv.style.display = 'block';
        sDiv.textContent   = `✓ تم تسجيل القسط ${rcvInstNum} بمبلغ ${fmt(amt)} د.ع للطالب ${getStudentName(updated)}`;
        setTimeout(() => { if (sDiv) sDiv.style.display = 'none'; }, 5000);
      }
      const next = newInst.findIndex((sl,i) => i > idx && sl === null);
      rcvInstNum = next === -1 ? rcvInstNum : next + 1;
      refresh();

      setTimeout(() => {
        printReceipt({
          studentName:  getStudentName(updated),
          grade:        updated.grade,
          section:      updated.section || '',
          code:         updated.code || '',
          instNum:      rcvInstNum === (next === -1 ? rcvInstNum : next + 1) ? idx + 1 : idx + 1,
          amount:       amt,
          date:         newInst[idx].date,
          schoolName:   getSchoolName(),
          academicYear: getAcademicYear(),
        });
      }, 300);
    });
  }

  else if (id === 'tab-eod') {
    el.querySelector('#eod-note-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const date  = el.querySelector('#eod-date').value;
      const notes = el.querySelector('#eod-notes').value;
      const found = eodRecords.find(r => r.date === date);
      if (found) saveEod(eodRecords.map(r => r.id === found.id ? {...r,notes} : r));
      else saveEod([...eodRecords, {id:Date.now(),date,notes}]);
      el.querySelector('#eod-notes').value = '';
      refresh();
    });
    el.addEventListener('click', e => {
      const btn = e.target.closest('[data-action="del-eod"]');
      if (!btn) return;
      if (confirm('حذف هذا السجل؟')) { saveEod(eodRecords.filter(r => r.id !== Number(btn.dataset.id))); refresh(); }
    });
  }

  else if (id === 'tab-staff') {
    el.addEventListener('click', e => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action, bid = Number(btn.dataset.id);
      if      (action === 'subtab-admin')     { staffSubTab = 'admin';    refresh(); }
      else if (action === 'subtab-teachers')  { staffSubTab = 'teachers'; refresh(); }
      else if (action === 'open-add-staff')   openStaffModal(null, false);
      else if (action === 'edit-staff')       openStaffModal(bid, false);
      else if (action === 'del-staff') {
        if (confirm('حذف هذا الموظف؟')) { saveStaff(staff.filter(x => x.id !== bid)); refresh(); }
      }
      else if (action === 'open-add-teacher') openStaffModal(null, true);
      else if (action === 'edit-teacher')     openStaffModal(bid, true);
      else if (action === 'del-teacher') {
        if (confirm('حذف هذا المدرس؟')) { saveTeachers(teachers.filter(x => x.id !== bid)); refresh(); }
      }
    });
  }

  else if (id === 'tab-expenses') {
    el.querySelector('#exp-search')?.addEventListener('input', e => { expSearch = e.target.value; refresh(); });
    el.addEventListener('click', e => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action, bid = Number(btn.dataset.id);
      if      (action === 'open-add-expense') openExpenseModal(null);
      else if (action === 'edit-expense')     openExpenseModal(bid);
      else if (action === 'del-expense') {
        if (confirm('حذف هذا المصروف؟')) { saveExpenses(expenses.filter(x => x.id !== bid)); refresh(); }
      }
    });
  }
}

/* ================================================================
   PRINT RECEIPT (DOUBLE COPY)
   ================================================================ */
function printReceipt({ studentName, grade, section, code, instNum, amount, date, schoolName, academicYear }) {
  const receiptBlock = (label) => `
    <div class="receipt-block">
      <div class="receipt-header">
        <div class="receipt-logo">🏫</div>
        <h2>${schoolName}</h2>
        <p>العام الدراسي: ${academicYear}</p>
        <h3>وصـل قبض</h3>
      </div>
      <table class="receipt-table">
        <tr><td class="r-label">اسم الطالب</td><td class="r-value">${studentName}</td></tr>
        <tr><td class="r-label">الصف / الشعبة</td><td class="r-value">${grade}${section ? ' / ' + section : ''}</td></tr>
        ${code ? `<tr><td class="r-label">رقم القيد</td><td class="r-value">${code}</td></tr>` : ''}
        <tr><td class="r-label">رقم القسط</td><td class="r-value">القسط (${instNum}) من أصل 8</td></tr>
        <tr><td class="r-label">المبلغ المستلم</td><td class="r-value amount">${Number(amount).toLocaleString()} دينار عراقي</td></tr>
        <tr><td class="r-label">تاريخ الاستلام</td><td class="r-value">${date}</td></tr>
      </table>
      <div class="receipt-footer">
        <div class="sig-block">
          <span>توقيع المستلم</span>
          <div class="sig-line"></div>
        </div>
        <div class="copy-label">${label}</div>
      </div>
    </div>`;

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body {
      font-family:'Cairo',sans-serif;
      background:#fff; color:#111;
      padding:10px; direction:rtl;
    }
    .receipt-block {
      border:2px solid #222;
      border-radius:8px;
      padding:16px 20px;
      max-width:420px; margin:0 auto;
    }
    .receipt-header { text-align:center; border-bottom:2px solid #222; padding-bottom:12px; margin-bottom:12px; }
    .receipt-logo { font-size:2rem; margin-bottom:4px; }
    .receipt-header h2 { font-size:1.1rem; font-weight:800; margin-bottom:2px; }
    .receipt-header p  { font-size:0.8rem; color:#555; }
    .receipt-header h3 { font-size:1rem; font-weight:700; margin-top:6px; color:#1a1a6e; }
    .receipt-table { width:100%; border-collapse:collapse; margin-bottom:14px; }
    .receipt-table tr { border-bottom:1px solid #eee; }
    .receipt-table tr:last-child { border-bottom:none; }
    .r-label { font-weight:700; padding:7px 8px; color:#444; width:38%; font-size:0.88rem; background:#f7f7f7; }
    .r-value { padding:7px 8px; font-size:0.9rem; }
    .r-value.amount { font-weight:800; font-size:1rem; color:#1a6e1a; }
    .receipt-footer {
      display:flex; justify-content:space-between; align-items:flex-end;
      padding-top:10px; border-top:1px solid #ddd;
    }
    .sig-block { font-size:0.82rem; color:#555; }
    .sig-line { width:120px; border-bottom:1px solid #999; margin-top:20px; }
    .copy-label {
      font-weight:800; font-size:0.85rem;
      border:2px solid #222; padding:4px 14px; border-radius:4px;
      background:#f0f0f0;
    }
    .cut-line {
      text-align:center; margin:14px 0;
      color:#aaa; font-size:0.8rem; letter-spacing:3px;
      position:relative;
    }
    .cut-line::before {
      content:''; position:absolute; top:50%; left:0; right:0;
      border-top:2px dashed #bbb; z-index:-1;
    }
    .cut-line span { background:#fff; padding:0 10px; }
    .action-bar { text-align:center; margin:16px 0; }
    .action-bar button {
      padding:10px 32px; font-size:1rem; cursor:pointer;
      font-family:'Cairo',sans-serif; font-weight:700;
      background:#1a6e1a; color:white; border:none; border-radius:8px;
      margin:0 6px;
    }
    .action-bar button.close-btn { background:#666; }
    @media print {
      .action-bar { display:none !important; }
    }
  </style>
</head>
<body>
  ${receiptBlock('نسخة الإدارة')}
  <div class="cut-line"><span>✂&nbsp;&nbsp;خط القص&nbsp;&nbsp;✂</span></div>
  ${receiptBlock('نسخة ولي الأمر')}
  <div class="action-bar">
    <button onclick="window.print()">🖨 طباعة</button>
    <button class="close-btn" onclick="window.close()">✕ إغلاق</button>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=520,height=720');
  if (!win) { alert('يرجى السماح للنوافذ المنبثقة في المتصفح لتفعيل الطباعة'); return; }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
}

/* ================================================================
   DOWNLOAD ZIP
   ================================================================ */
async function downloadZip() {
  if (typeof JSZip === 'undefined') {
    alert('مكتبة JSZip غير محملة. يرجى التأكد من الاتصال بالإنترنت.');
    return;
  }
  try {
    const zip = new JSZip();

    const [cssRes, jsRes] = await Promise.all([
      fetch('./style.css'),
      fetch('./script.js'),
    ]);

    if (!cssRes.ok || !jsRes.ok) throw new Error('تعذّر تحميل الملفات');

    const cssText = await cssRes.text();
    const jsText  = await jsRes.text();

    const htmlContent = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>نظام إدارة المدرسة</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@300;400;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css">
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"><\/script>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <div id="login-screen" style="display:none"></div>
  <div id="setup-screen" style="display:none"></div>
  <div id="app" style="display:none">
    <header class="app-header">
      <div class="header-logo"><i class="fas fa-school"></i></div>
      <div class="header-text">
        <h1 id="header-school-name">نظام إدارة المدرسة</h1>
        <span id="header-year">العام الدراسي</span>
      </div>
      <div class="header-actions">
        <button class="btn-icon" onclick="downloadZip()" title="تحميل ZIP"><i class="fas fa-download"></i></button>
        <button class="btn-icon" onclick="logout()" title="تسجيل الخروج"><i class="fas fa-sign-out-alt"></i></button>
      </div>
    </header>
    <main>
      <div id="tab-students"  class="tab-content active"></div>
      <div id="tab-receive"   class="tab-content"></div>
      <div id="tab-eod"       class="tab-content"></div>
      <div id="tab-staff"     class="tab-content"></div>
      <div id="tab-expenses"  class="tab-content"></div>
      <div id="tab-dashboard" class="tab-content"></div>
    </main>
    <nav class="bottom-nav">
      <div class="nav-item active" data-tab="tab-students"><i class="fas fa-users"></i><span>الطلاب</span></div>
      <div class="nav-item" data-tab="tab-receive"><i class="fas fa-hand-holding-usd"></i><span>الاستلام</span></div>
      <div class="nav-item" data-tab="tab-eod"><i class="fas fa-calendar-check"></i><span>نهاية اليوم</span></div>
      <div class="nav-item" data-tab="tab-staff"><i class="fas fa-user-tie"></i><span>الموظفون</span></div>
      <div class="nav-item" data-tab="tab-expenses"><i class="fas fa-receipt"></i><span>المصاريف</span></div>
      <div class="nav-item" data-tab="tab-dashboard"><i class="fas fa-chart-pie"></i><span>الإحصاء</span></div>
    </nav>
  </div>
  <div id="modal-root"></div>
  <script src="script.js"><\/script>
</body>
</html>`;

    zip.file('index.html', htmlContent);
    zip.file('style.css',  cssText);
    zip.file('script.js',  jsText);

    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = 'school-management.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    alert('حدث خطأ أثناء إنشاء الملف المضغوط: ' + err.message);
  }
}

/* ================================================================
   INIT — MAIN APP
   ================================================================ */
function initApp() {
  const settings = getSettings();
  document.getElementById('app').style.display = '';
  const nameEl = document.getElementById('header-school-name');
  const yearEl = document.getElementById('header-year');
  if (nameEl) nameEl.textContent = getSchoolName();
  if (yearEl) yearEl.textContent = 'العام الدراسي ' + getAcademicYear();

  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => setTab(item.dataset.tab));
  });
  renderTab('tab-students');
}

document.addEventListener('DOMContentLoaded', () => {
  if (!isLoggedIn()) {
    renderLoginScreen();
    return;
  }
  const settings = getSettings();
  if (!settings) {
    renderSetupScreen();
    return;
  }
  initApp();
});
