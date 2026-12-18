/* Cycle 12: deterministic, non-persistent academic scenarios. */
(function(root){
  'use strict';
  function calculate(input){
    const base=input&&input.base||{};
    const qp=Number(base.qualityPoints), attempted=Number(base.attemptedCredits);
    if(!Number.isFinite(qp)||!Number.isFinite(attempted)||attempted<0) return {ok:false,reason:'invalid-baseline'};
    const rows=Array.isArray(input.rows)?input.rows:[];
    let addQp=0, addCredits=0, unknown=[];
    const seen=new Set();
    for(const row of rows){
      const code=String(row.code||'').trim();
      const credits=Number(row.credits), point=Number(row.point);
      if(!code||!Number.isFinite(credits)||credits<=0||!Number.isFinite(point)||point<0||point>4){unknown.push({code:code||'Unnamed course',reason:'missing-or-invalid-course-data'});continue;}
      const key=code.toUpperCase();
      if(seen.has(key)) return {ok:false,reason:'duplicate-course',code};
      seen.add(key); addQp+=point*credits; addCredits+=credits;
    }
    if(unknown.length) return {ok:false,reason:'incomplete-input',unknown};
    const totalCredits=attempted+addCredits;
    if(totalCredits<=0) return {ok:false,reason:'no-graded-credits'};
    const cgpa=(qp+addQp)/totalCredits;
    return {ok:true,cgpa,displayCgpa:cgpa.toFixed(2),baseCgpa:attempted>0?qp/attempted:null,addedCredits:addCredits,totalAttemptedCredits:totalCredits,qualityPoints:qp+addQp,change:attempted>0?cgpa-(qp/attempted):null,rows:rows.map(r=>({code:String(r.code).trim(),credits:Number(r.credits),point:Number(r.point)})),hypothetical:true,formula:'(existing quality points + Σ(grade points × course credits)) ÷ (existing attempted credits + Σ course credits)'};
  }
  function compareCreditLoads(rows){
    const valid=(rows||[]).filter(r=>Number.isFinite(Number(r.credits))&&Number(r.credits)>0);
    return {courses:valid.length,credits:valid.reduce((s,r)=>s+Number(r.credits),0),missing:(rows||[]).length-valid.length};
  }
  root.GradacusScenarioCore={calculate,compareCreditLoads};
  if(typeof module!=='undefined'&&module.exports) module.exports=root.GradacusScenarioCore;
})(typeof window!=='undefined'?window:globalThis);
