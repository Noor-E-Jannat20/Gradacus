/* ======================================================================
   Gradacus: brand voice, pure copy and wording logic (Cycle 3).

   No DOM and no storage in this file, so it can be loaded as a classic <script> in the browser
   (window.GradacusVoice) and imported by the unit tests (src/brand-voice.test.js).

   This is the one place for wording that is shared between screens, or that depends on real data:
   section introductions, the two brand statements, shared empty states, sign-in errors, notification
   wording and the "hard work is showing" check. Wording that belongs to one screen stays next to that
   screen (dashboard-core.js for the dashboard greeting, profile-core.js for form validation).

   Rules this file follows (see CYCLE-3-NOTES.md):
     - Nothing here may claim something the app does not do (there is no gradesheet import, so no copy mentions one).
     - Technical controls keep plain names (Save Changes, Delete Deadline, Sign Out, Calculate CGPA).
     - Anything that claims a change in the student's results (cgpaImprovement) is derived from recorded numbers only.
   ====================================================================== */
(function (root) {
  'use strict';

  /* The two statements. Use sparingly: the first on the landing page, the second once at the first welcome. */
  const PHILOSOPHY = {
    primary: 'Measure your progress. Chart your course.',
    secondary: 'Your journey. Your pace. Your Gradacus.'
  };

  /* Section introductions. The static page headings in index.html must match these exactly
     (src/brand-voice.test.js reads index.html and checks). Feature names stay as the navigation names them. */
  const SECTIONS = {
    dashboard: { heading: 'A moment to take stock.',       description: 'See where you stand and what deserves your attention.' },
    cgpa:      { heading: 'Know your bearings.',           description: 'Understand your academic standing with clarity.' },
    roadmap:   { heading: 'The road ahead.',               description: 'Plan your semesters with a clearer sense of direction.' },
    deadlines: { heading: 'Make room for what matters.',   description: 'Keep important dates within sight.' },
    reference: { heading: 'Find your academic bearings.',  description: 'Official resources to help inform your academic decisions.' }
  };

  /* Empty states shared by more than one screen. */
  const EMPTY = {
    courses: {
      title: 'Let’s build your course history.',
      text: 'Add a course, or load your degree’s suggested courses to get started.'
    },
    deadlines: {
      title: 'Your schedule is clear.',
      text: 'Enjoy the breathing room. You can add your next academic deadline whenever you’re ready.'
    },
    deadlinesFiltered: 'No deadlines match these filters. Try changing or clearing a filter.',
    notifications: 'Nothing new right now. Approaching and overdue deadlines will appear here.'
  };
  const joinEmpty = e => (e && e.title ? e.title + ' ' + e.text : '');

  /* ---------- notifications and completion (always tied to a real deadline) ---------- */

  const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

  // "Your CSE422 assignment is approaching." The type 'Other' (or no type) reads as plain "deadline".
  function approachingTitle(courseCode, type) {
    const c = clean(courseCode), t = clean(type).toLowerCase();
    const noun = !t || t === 'other' ? 'deadline' : t;
    return 'Your ' + (c ? c + ' ' : '') + noun + ' is approaching.';
  }

  const OVERDUE = {
    title: 'This deadline has passed.',
    text: 'You can still update its status or review your schedule.'
  };

  // Used as a toast when the student marks a deadline complete. title is the deadline's own title.
  // `remaining` (optional) is how many open deadlines are left; at zero the toast says so instead of repeating itself.
  function completedToast(title, remaining) {
    const t = clean(title);
    if (remaining === 0) return 'Your ' + (t || 'deadline') + ' has been marked complete. That was the last open deadline.';
    return 'Your ' + (t || 'deadline') + ' has been marked complete. One less thing to worry about.';
  }
  function reopenedToast(title) {
    const t = clean(title);
    return 'Your ' + (t || 'deadline') + ' is open again.';
  }

  /* ---------- "Your hard work is showing." ---------- */

  // Only when the recorded numbers confirm it: a usable previous CGPA + credits the student entered, at least one counted
  // graded course in the table, and a current CGPA that is higher than that previous CGPA once both are rounded to the
  // two decimals the app shows. Returns null otherwise (never a guess, never for equal or lower).
  function cgpaImprovement(o) {
    const x = o || {};
    const prior = Number(x.priorCgpa), credits = Number(x.priorCredits), now = Number(x.cgpa), counted = Number(x.countedCredits);
    if (x.priorCgpa === '' || x.priorCgpa == null || x.priorCredits === '' || x.priorCredits == null) return null;
    if (!Number.isFinite(prior) || prior < 0 || !(credits > 0) || !Number.isFinite(now) || !(counted > 0)) return null;
    const r2 = n => Math.round(n * 100) / 100;
    const cents = Math.round((r2(now) - r2(prior)) * 100);
    if (cents < 1) return null;
    return {
      title: 'Your hard work is showing.',
      text: 'Up ' + (cents / 100).toFixed(2) + ' from the previous CGPA you entered (' + r2(prior).toFixed(2) + ').',
      delta: cents / 100
    };
  }

  /* ---------- sign-in messages ---------- */

  const AUTH_ERRORS = {
    'auth/invalid-email': 'That email address doesn’t look quite right. Check it and try again.',
    'auth/missing-email': 'Enter your email address to continue.',
    'auth/missing-password': 'Enter your password to continue.',
    'auth/user-not-found': 'We couldn’t find an account with that email. Check the address, or create an account.',
    'auth/wrong-password': 'That password doesn’t match. Try again, or choose “Forgot password?”.',
    'auth/invalid-credential': 'That email and password don’t match. Check them and try again.',
    'auth/email-already-in-use': 'An account with that email already exists. Try logging in instead.',
    'auth/weak-password': 'Choose a password with at least 6 characters.',
    'auth/user-disabled': 'This account has been disabled. Please contact the site owner for help.',
    'auth/too-many-requests': 'There have been too many attempts for now. Wait a few minutes, then try again.',
    'auth/network-request-failed': 'We couldn’t reach the sign-in service. Check your connection and try again.',
    'auth/operation-not-allowed': 'Email and password sign-in isn’t turned on for this site yet. Please contact the site owner.',
    'auth/unauthorized-domain': 'This site’s address isn’t authorised for sign-in yet. Please contact the site owner.',
    'auth/invalid-api-key': 'The sign-in service isn’t set up correctly. Please contact the site owner.',
    'auth/operation-not-supported-in-this-environment': 'Sign-in needs this page to be opened over http(s) with browser storage enabled. It won’t work from a local file.'
  };
  // Known code -> its message. Anything else keeps the technical code in brackets so it can be reported, never a bare "Something went wrong".
  function authError(code) {
    const c = clean(code);
    if (AUTH_ERRORS[c]) return AUTH_ERRORS[c];
    return 'We couldn’t complete that request' + (c ? ' (' + c + ')' : '') + '. Please try again in a moment.';
  }

  const AUTH = {
    emailNeeded: 'Enter your email address to continue.',
    passwordNeeded: 'Enter your password to continue.',
    passwordShort: 'Choose a password with at least 6 characters.',
    serviceUnavailable: 'We couldn’t reach the sign-in service. Check your connection and reload the page. You can still continue without an account.',
    localFile: 'Sign-in needs this page to be opened over http(s), for example from localhost or your hosting address. It won’t work from a local file.',
    resetNeedsEmail: 'Enter your email address above, then choose “Forgot password?” again.',
    // Firebase answers the same way whether or not the address has an account, so the wording must not promise that one exists.
    resetSent: 'If an account exists for that email, a reset link is on its way. Check your inbox and your spam folder.'
  };

  /* ---------- saving ---------- */

  const SAVE = {
    // Browser storage rejects a write as a whole (the previous value is kept), so this statement is accurate for guests.
    guestFailed: 'We couldn’t save your changes to this device. Browser storage may be full or blocked. Your previously saved records are unchanged.',
    // Deliberately says nothing about what the server holds: a dropped connection cannot prove the write did not arrive.
    cloudFailed: 'We couldn’t save your latest changes. Check your connection and try again.',
    statusFailed: 'Couldn’t save changes',
    // No answer from the server yet: the changes are still on this page and are being retried, so this is not a failure and not a confirmation.
    statusWaiting: 'Waiting to save',
    cloudWaiting: 'We haven’t had a reply from the server yet, so your latest changes aren’t saved. They stay on this page, and we’ll keep trying. Please keep this tab open.',
    // Signing out discards what this page holds.
    leaveUnsaved: 'Some of your latest changes haven’t been saved yet. If you sign out now, they will be lost. Sign out anyway?',
    // Records that were saved on this device while using Gradacus without an account.
    adoptPending: 'Adding your records from this device to your account. They stay on this device until your account confirms it has them.',
    adoptSaved: 'Your records from this device have been added to your account.',
    adoptFailed: 'We couldn’t add your records from this device to your account yet. They are still saved on this device, and we’ll keep trying while this page is open.',
    keptSeparate: 'This account already has saved records, so the records on this device were left as they are and not added. They remain on this device, and you can review them in Settings.',
    guestUnreadable: 'We found records on this device that we couldn’t read. A copy has been kept aside so nothing is lost.',
    // Saved records exist but this version cannot read them. app.js blocks every save in this state.
    unreadableBanner: 'Your saved records are in a form this version can’t read, so saving is paused and they have not been changed. Please contact the site owner before making changes.',
    // Shown only while saving is blocked because the load failed (app.js never writes in that state).
    loadFailedBanner: 'We couldn’t load your saved records, so changes aren’t being saved right now. Your existing records have not been changed. Check your connection, then press Retry.',

    /* ---- Cycle 9: conflicts, sessions, recovery, export, deletion ---- */
    statusConflict: 'Saving paused: review needed',
    statusAuth: 'Sign in again to save',
    // Said only when nothing was written: a conflict is detected before the write, so the account copy is untouched.
    conflictBanner: 'Your account was changed somewhere else, so saving is paused. Nothing has been overwritten. Choose which version to keep.',
    conflictReview: 'Review',
    conflictTitle: 'Two versions of your records',
    conflictIntro: 'These records were changed on another device or tab since you opened them here. To protect both, nothing has been saved from this page. Choose the version to keep.',
    conflictRecoveredIntro: 'Changes made on this device last time were never confirmed by your account, and your account has changed since. Nothing has been overwritten. Choose the version to keep.',
    conflictDiscardNote: 'The version you don’t keep is discarded. Download it first if you want a copy.',
    keepSaved: 'Keep the saved version',
    keepDevice: 'Keep this page’s version',
    decideLater: 'Decide later',
    keptSavedDone: 'Showing the version saved in your account. The other version was discarded.',
    keptDeviceDone: 'Saving this page’s version to your account.',
    remoteUnreadable: 'The saved version can’t be read by this version of Gradacus, so it can’t be shown. Download it before choosing anything.',
    // A save that is rejected for a reason a retry cannot fix.
    cloudTooLarge: 'Your records have grown too large to save in one piece. Your latest changes are not saved. Export your records, then remove some old entries.',
    cloudRejected: 'Your account refused the latest changes, so they aren’t saved. Your earlier records are unchanged. Export your records to keep a copy.',
    notSavable: 'Your records are in a form that can’t be saved safely, so saving is paused. Your earlier records are unchanged. Export your records to keep a copy.',
    // Session
    authExpired: 'We couldn’t save because your session may have ended or no longer has permission. Your latest changes are kept on this device. Sign in again to save them.',
    authBanner: 'Saving is paused because your session may have ended. Your latest changes are kept on this device. Sign in again to save them.',
    authSignInAgain: 'Sign in again',
    sessionEndedKept: 'Your session ended. Changes made since the last confirmed save were kept on this device. Sign in to the same account to be offered them again.',
    sessionEndedNotKept: 'Your session ended, and we couldn’t keep your latest unsaved changes on this device. Changes the server confirmed are safe.',
    sessionEnded: 'Your session ended. Sign in again to continue.',
    // Recovery of changes that only ever reached this device
    restoredDraft: 'Restored changes from this device that your account had not confirmed. Saving them now.',
    // Migration
    alreadyAdopted: 'Your records from this device were already in your account, so the copy on this device was removed.',
    // Another device saved while this page was idle and nothing here was unsaved
    refreshedFromAccount: 'Your account was updated on another device. Showing the latest saved version.',
    guestChangedElsewhere: 'The records on this device were changed in another tab. Showing the current copy.',
    // Checks on the records themselves
    creditsInvalid: 'Credits must be a number above 0 and up to 30. This value isn’t saved yet.',
    creditsRestored: 'That credit value wasn’t valid, so it was put back as it was.',
    priorCgpaInvalid: 'Previous CGPA must be a number from 0 to 4. This value isn’t saved yet.',
    priorCreditsInvalid: 'Previous credits must be a number from 0 to 400. This value isn’t saved yet.',
    priorRestored: 'That value wasn’t valid, so it was put back as it was.',
    // Export and account removal
    exportDone: 'Your records were downloaded as a file.',
    exportFailed: 'We couldn’t create the download. Your records are unchanged.',
    deleteGuestDone: 'The records on this device were removed.',
    deleteNeedsPassword: 'Enter your password to confirm.',
    deleteWrongPassword: 'That password isn’t right. Nothing was deleted.',
    deleteNetwork: 'We couldn’t reach the server, so nothing was deleted. Check your connection and try again.',
    deleteRecordsGoneAuthKept: 'Your records were deleted, but we couldn’t remove your sign-in. Sign in and choose Delete account again.',
    deleteDone: 'Your account and its saved records were deleted.'
  };

  root.GradacusVoice = {
    PHILOSOPHY, SECTIONS, EMPTY, AUTH, AUTH_ERRORS, SAVE, OVERDUE,
    joinEmpty, approachingTitle, completedToast, reopenedToast, cgpaImprovement, authError
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
