# SBSH-LMS roadmap

| Priority | Existing behavior or gap | Acceptance criterion |
| --- | --- | --- |
| High — finalization | A serializable write helper and finalized grade snapshots exist; concurrent behavior is unverified. | Race finalization against grading, submissions, assessment/module edits, and weight changes. Each write is reflected in the finalized state or rejected; no later write changes it. |
| High — access | Onboarding allows self-selection of Teacher; students can self-enroll in published subjects. Password login does not require verified email. | Password and Google users meet the same verification, approval, and role checks. Students need verified enrollment; teachers see only assigned subjects and sections. |
| High — submission integrity | Drafts exist. Repeat submission can replace submitted answers and timestamps before grading; the submit action does not check the deadline. | Duplicate requests preserve the first confirmed attempt. Server-side deadline and attempt checks apply; late draft saves cannot overwrite submissions. |
| Next — learning workflow | Term tabs, ordered modules, lessons, and term exams exist. The schema does not enforce 18 modules or identify the six component types. | Each term tracks modules 1–18 using the components in `AGENTS.md`. Exam access checks completion, enrollment, schedule, and remaining attempts on open and submit, explaining any lock. |
| Next — performance | Provisional grades and final snapshots exist; default weights do not establish school policy. | Grade breakdowns and reports reconcile to approved weights and stored results. Pending work, graded zeroes, completion, and released grades remain distinct. |
