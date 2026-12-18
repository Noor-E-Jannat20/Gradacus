// The Cycle 10 text of computeStats(), kept verbatim as the reference for src/computestats-regression.test.js. Not loaded by the app.
function computeStats(){
  const prior = Integrity.effectivePrior(state);
  const hasPrior = prior.usable;
  const priorCgpa = prior.cgpa, priorCredits = prior.credits;

  let qualityPoints = hasPrior ? priorCgpa * priorCredits : 0;
  let attemptedCredits = hasPrior ? priorCredits : 0;
  let earnedCredits = hasPrior ? priorCredits : 0;
  let tableActiveCredits = 0;

  state.courses.forEach(c => {
    const status = Integrity.courseStatus(c);
    if (!status.counts) return;
    const credits = status.credits;
    const grade = gradeFromLetter(c.grade);
    if (!grade) return;
    qualityPoints += grade.point * credits;
    attemptedCredits += credits;
    tableActiveCredits += credits;
    if (grade.point > 0) earnedCredits += credits;
  });

  const cgpa = attemptedCredits > 0 ? (qualityPoints / attemptedCredits) : null;
  return { cgpa, earnedCredits, tableActiveCredits };
}

