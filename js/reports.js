
window.renderReports=async function(){
 const [ta,sa]=await Promise.all([
  SchoolDB.all("teacherAttendance"),
  SchoolDB.all("studentAttendance")
 ]);
 return `<div class="panel">
  <div class="panel-head">
   <h2>Attendance Reports</h2>
   <button class="btn btn-light" onclick="window.print()">Print Report</button>
  </div>
  <div class="toolbar">
   <div class="field"><label>From Date</label><input type="date" id="reportFrom"></div>
   <div class="field"><label>To Date</label><input type="date" id="reportTo"></div>
   <button class="btn btn-primary" id="runReport">Generate</button>
  </div>
  <div id="reportOutput">${reportSummary(ta,sa)}</div>
 </div>`;
};

function reportSummary(ta,sa){
 const calc=a=>{
  const p=a.filter(x=>x.status==="Present").length;
  const ab=a.filter(x=>x.status==="Absent").length;
  const l=a.filter(x=>x.status==="Leave").length;
  return {p,ab,l,pct:a.length?Math.round(p/a.length*100):0,total:a.length};
 };
 const t=calc(ta),s=calc(sa);
 return `<div class="report-cards">
  <div class="report-card">
   <span class="muted">Teacher Present / Absent / Leave</span>
   <strong>${t.p} / ${t.ab} / ${t.l}</strong>
   <span class="muted">${t.pct}% present · ${t.total} records</span>
  </div>
  <div class="report-card">
   <span class="muted">Student Present / Absent / Leave</span>
   <strong>${s.p} / ${s.ab} / ${s.l}</strong>
   <span class="muted">${s.pct}% present · ${s.total} records</span>
  </div>
 </div>`;
}

window.initReports=function(){
 SMS.$("#runReport").onclick=async()=>{
  const from=SMS.$("#reportFrom").value;
  const to=SMS.$("#reportTo").value;
  const [ta,sa]=await Promise.all([
   SchoolDB.all("teacherAttendance"),
   SchoolDB.all("studentAttendance")
  ]);
  const filter=a=>a.filter(r=>(!from||r.date>=from)&&(!to||r.date<=to));
  SMS.$("#reportOutput").innerHTML=reportSummary(filter(ta),filter(sa));
 };
};

// RESULT CARDS
window.renderResultCards=async function(){
 const [students,subjects,monthly,exams]=await Promise.all([
  SchoolDB.all("students"),
  SchoolDB.all("subjects"),
  SchoolDB.all("monthlyTests"),
  SchoolDB.all("examResults")
 ]);

 const years=[...new Set([...monthly,...exams].map(x=>String(x.year||"")).filter(Boolean))]
  .sort((a,b)=>b.localeCompare(a));

 const schoolName=localStorage.getItem("gglSchoolName")||
  document.querySelector(".school-name")?.textContent||
  "Garrison Good Luck Science School";

 const classes=[...new Set(students.map(s=>String(s.class||"")).filter(Boolean))];

 return `<div class="panel result-tools">
  <div class="panel-head">
   <h2>Student Result Cards</h2>
   <span class="muted">Select exam period and class, then print all matching students.</span>
  </div>

  <div class="result-filter-grid">
   <div class="field"><label>Year</label>
    <select id="rcYear">
     <option value="">All Years</option>
     ${years.map(y=>`<option value="${SMS.esc(y)}">${SMS.esc(y)}</option>`).join("")}
    </select>
   </div>

   <div class="field"><label>Month</label>
    <select id="rcMonth">
     <option value="">All Months</option>
     ${MONTHS.map(m=>`<option>${m}</option>`).join("")}
    </select>
   </div>

   <div class="field"><label>Test / Exam Type</label>
    <select id="rcType">
     <option value="">All Types</option>
     <option value="Monthly Test">Monthly Test</option>
     <option value="First Term">First Term</option>
     <option value="Mid Term">Mid Term</option>
     <option value="Annual">Annual Exam</option>
    </select>
   </div>

   <div class="field"><label>Class</label>
    <select id="rcClass">
     <option value="">All Classes</option>
     ${classes.map(c=>`<option>${SMS.esc(c)}</option>`).join("")}
    </select>
   </div>

   <div class="field"><label>Student (optional)</label>
    <select id="rcStudent">
     <option value="">All Students in Class</option>
     ${students.map(st=>`<option value="${SMS.esc(st.rollNo)}">${SMS.esc(st.rollNo)} — ${SMS.esc(st.name)}</option>`).join("")}
    </select>
   </div>

   <div class="field"><label>Print Page Size</label>
    <select id="rcPageSize">
     <option value="A4">A4</option>
     <option value="A5">A5</option>
     <option value="Letter">Letter</option>
     <option value="Legal">Legal</option>
    </select>
   </div>
  </div>

  <div class="result-branding">
   <div class="field">
    <label>School Name (also updates main screen)</label>
    <input id="rcSchoolName" value="${SMS.esc(schoolName)}" maxlength="100">
   </div>
   <div class="field">
    <label>School Monogram</label>
    <div class="monogram-preview">
     <img src="./icon-192.png" alt="School monogram">
     <span>Current app monogram</span>
    </div>
   </div>
  </div>

  <div class="form-actions">
   <button class="btn btn-primary" id="rcShow">Show Result Cards</button>
   <button class="btn btn-light" id="rcPrint">Print All Shown Cards</button>
   <span class="muted" id="rcCount">No cards displayed</span>
  </div>
 </div>

 <div id="cardOutput" class="result-print-area"></div>
 <style id="resultPrintPageStyle">@page{size:A4 portrait;margin:10mm}</style>`;
};

window.initResultCards=function(){
 const $=s=>SMS.$(s);
 let cardStudents=[];

 const saveBrand=()=>{
  const name=$("#rcSchoolName").value.trim()||"Garrison Good Luck Science School";
  localStorage.setItem("gglSchoolName",name);
  document.querySelectorAll(".school-name").forEach(el=>el.textContent=name);
 };

 $("#rcSchoolName").addEventListener("change",saveBrand);

 $("#rcSchoolName").addEventListener("input",()=>{
  document.querySelectorAll(".school-name").forEach(el=>el.textContent=$("#rcSchoolName").value);
 });

 $("#rcPageSize").onchange=()=>{
  $("#resultPrintPageStyle").textContent=
   `@page{size:${$("#rcPageSize").value} portrait;margin:10mm}`;
 };

 $("#rcClass").onchange=()=>{
  const cls=$("#rcClass").value,st=$("#rcStudent");
  [...st.options].forEach((o,i)=>{
   if(i===0)return;
   const found=cardStudents.find(x=>String(x.rollNo)===o.value);
   o.hidden=!!(cls&&found&&String(found.class)!==cls);
  });
  if(st.selectedOptions[0]?.hidden)st.value="";
 };

 $("#rcShow").onclick=async()=>{
  saveBrand();

  const [students,subjects,monthly,exams]=await Promise.all([
   SchoolDB.all("students"),
   SchoolDB.all("subjects"),
   SchoolDB.all("monthlyTests"),
   SchoolDB.all("examResults")
  ]);

  const year=$("#rcYear").value;
  const month=$("#rcMonth").value;
  const type=$("#rcType").value;
  const cls=$("#rcClass").value;
  const roll=$("#rcStudent").value;

  const allResults=[
   ...monthly.map(r=>({...r,_kind:"Monthly Test"})),
   ...exams.map(r=>({...r,_kind:String(r.examType||"Exam")}))
  ];

  const matches=allResults.filter(r=>
   (!year||String(r.year)===year)&&
   (!month||String(r.month||"")===month)&&
   (!type||(type==="Monthly Test"?r._kind==="Monthly Test":r._kind===type))&&
   (!cls||String(r.class||"")===cls)
  );

  const validRolls=new Set(matches.map(r=>String(r.rollNo)));

  cardStudents=students.filter(st=>
   (!cls||String(st.class||"")===cls)&&
   (!roll||String(st.rollNo)===roll)&&
   (!year&&!month&&!type?true:validRolls.has(String(st.rollNo)))
  );

  if(!cardStudents.length){
   $("#cardOutput").innerHTML='<div class="empty-state">No result records found for the selected filters.</div>';
   $("#rcCount").textContent="0 cards";
   return;
  }

  const school=localStorage.getItem("gglSchoolName")||"Garrison Good Luck Science School";
  const esc=SMS.esc;

  $("#cardOutput").innerHTML=cardStudents.map(st=>{
   const rows=matches.filter(r=>
    String(r.rollNo)===String(st.rollNo)&&
    (!r.class||String(r.class)===String(st.class))
   );

   const classSubjects=subjects.filter(x=>!x.class||String(x.class)===String(st.class));

   const subjectNames=[...new Set([
    ...classSubjects.map(x=>String(x.subject||"")),
    ...rows.map(x=>String(x.subject||""))
   ].filter(Boolean))];

   let total=0,obtained=0;

   const body=subjectNames.map(subject=>{
    const r=rows.filter(x=>String(x.subject)===subject)
     .sort((a,b)=>String(a.date||"").localeCompare(String(b.date||"")))
     .slice(-1)[0];

    const tm=r?Number(r.total)||0:0;
    const om=r?Number(r.obtained)||0:0;

    total+=tm;
    obtained+=om;

    const pct=tm?om/tm*100:0;
    const grade=r?.grade||(pct>=80?"A+":pct>=70?"A":pct>=60?"B":pct>=50?"C":pct>=40?"D":r?"F":"—");

    return `<tr>
     <td>${esc(subject)}</td>
     <td>${r?tm:"—"}</td>
     <td>${r?om:"—"}</td>
     <td>${grade}</td>
    </tr>`;
   }).join("");

   return `<article class="result-card-print">
    <header class="result-card-heading">
     <img src="./icon-192.png" alt="School Monogram">
     <div class="result-card-heading-text">
      <h2>${esc(school)}</h2>
      <div class="result-card-title">STUDENT RESULT CARD</div>
      <div class="result-card-subtitle">
       ${esc(type||"Examination")}${month?" · "+esc(month):""}${year?" · "+esc(year):""}
      </div>
     </div>
    </header>

    <div class="result-student-meta">
     <div><b>Class:</b> ${esc(st.class||"")}</div>
     <div><b>Roll No:</b> ${esc(st.rollNo||"")}</div>
     <div><b>Student Name:</b> ${esc(st.name||"")}</div>
     <div><b>Father's Name:</b> ${esc(st.guardian||"")}</div>
    </div>

    <table class="result-marks-table">
     <thead>
      <tr>
       <th>Subject</th>
       <th>Total Marks</th>
       <th>Obtained Marks</th>
       <th>Grade</th>
      </tr>
     </thead>
     <tbody>
      ${body||'<tr><td colspan="4">No subject records</td></tr>'}
      <tr class="result-total-row">
       <th>Total</th>
       <th>${total}</th>
       <th>${obtained}</th>
       <th>${total?((obtained/total)*100).toFixed(1)+"%":"—"}</th>
      </tr>
     </tbody>
    </table>

    <div class="result-remarks">
     <b>Remarks:</b>
     <div contenteditable="true" class="remarks-edit" data-placeholder="Write remarks for this student before printing..."></div>
    </div>

    <!-- Signature area: div instead of footer -->
    <div class="result-signatures">
     <div class="signature-block">
      <span class="signature-line"></span>
      <strong>Class Teacher's Signature</strong>
     </div>
     <div class="signature-block">
      <span class="signature-line"></span>
      <strong>Principal's Signature</strong>
     </div>
    </div>
   </article>`;
  }).join("");

  $("#rcCount").textContent=`${cardStudents.length} result card(s) shown`;
 };

 $("#rcPrint").onclick=()=>{
  if(!$("#cardOutput").children.length){
   SMS.toast("First show result cards");
   return;
  }
  saveBrand();
  $("#rcPageSize").dispatchEvent(new Event("change"));
  window.print();
 };
};
