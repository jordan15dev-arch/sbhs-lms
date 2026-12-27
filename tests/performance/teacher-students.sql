-- Synthetic test data only. 50 sections of 40 across four grades, eight subjects per section.
INSERT INTO "User" (id,name,email,role,"updatedAt")
SELECT 's'||i,'Student '||i,i||'@student.test','student',now() FROM generate_series(0,1999) i;
INSERT INTO "User" (id,name,email,role,"teacherReview","updatedAt")
SELECT 't'||i,'Teacher '||i,i||'@teacher.test','teacher','APPROVED',now() FROM generate_series(0,49) i;
INSERT INTO "User" (id,name,email,role,"updatedAt") VALUES ('admin','Admin','admin@school.test','admin',now());
INSERT INTO "Section" (id,name,number,"gradeLevelId","academicYear","updatedAt")
SELECT 'c'||i,'Class '||i,i/4+1,'grade_'||(7+i%4),'2026-2027',now() FROM generate_series(0,49) i;
INSERT INTO "SectionEnrollmentRequest" (id,"studentId","sectionId","reviewStatus","decidedAt")
SELECT 'r'||i,'s'||i,'c'||(i/40),'APPROVED',now() FROM generate_series(0,1999) i;
INSERT INTO "StudentSectionMembership" (id,"studentId","sectionId","sourceRequestId")
SELECT 'm'||id,"studentId","sectionId",id FROM "SectionEnrollmentRequest";
INSERT INTO "SubjectDefinition" (id,title,"gradeLevelId","updatedAt")
SELECT 'd'||g||'-'||n,'Subject '||n,'grade_'||g,now() FROM generate_series(7,10) g, generate_series(0,7) n;
INSERT INTO "Subject" (id,title,published,"teacherId","subjectDefinitionId","academicYear","juniorHighWorkflow","updatedAt")
SELECT 'o'||i||'-'||n,'Subject '||n,true,'t'||((i+n)%50),'d'||(7+i%4)||'-'||n,'2026-2027',true,now()
FROM generate_series(0,49) i, generate_series(0,7) n;
INSERT INTO "SectionSubject" (id,"sectionId","subjectId","subjectDefinitionId")
SELECT id,'c'||split_part(substr(id,2),'-',1),id,"subjectDefinitionId" FROM "Subject";
INSERT INTO "Enrollment" (id,"studentId","subjectId","reviewStatus",source,"sectionRequestId")
SELECT r.id||o.id,r."studentId",o."subjectId",'APPROVED','SECTION_APPROVAL',r.id
FROM "SectionEnrollmentRequest" r JOIN "SectionSubject" o USING ("sectionId");
INSERT INTO "SubjectTerm" (id,"subjectId",term,"updatedAt")
SELECT id||term,id,term,now() FROM "Subject",unnest(enum_range(NULL::"Term")) term;
INSERT INTO "Module" (id,title,position,term,"subjectId")
SELECT id||'-'||n,'Module '||n,n,term,"subjectId" FROM "SubjectTerm",generate_series(1,18) n;
INSERT INTO "Lesson" (id,title,position,"moduleId")
SELECT id||'L'||n,'Reading '||n,n,id FROM "Module",generate_series(1,3) n;
INSERT INTO "Assessment" (id,"subjectTermId","moduleId",scope,type,title,"maxScore",position,"updatedAt")
SELECT id||kind,"subjectId"||term,id,'MODULE',kind::"AssessmentType",kind,10,1,now()
FROM "Module",unnest(ARRAY['ACTIVITY','QUIZ','ASSIGNMENT']) kind;
INSERT INTO "Assessment" (id,"subjectTermId",scope,type,title,"maxScore",position,"updatedAt")
SELECT id||'exam',id,'TERM','EXAM','Exam',100,99,now() FROM "SubjectTerm";
INSERT INTO "CurriculumSlot" ("moduleId",kind,published,required,"lessonId")
SELECT "moduleId",(ARRAY['LEARNING_MATERIAL','ANALYSIS_APPLICATION','GENERALIZATION'])[position]::"ComponentKind",
true,true,id FROM "Lesson";
INSERT INTO "CurriculumSlot" ("moduleId",kind,published,required,"assessmentId","assessmentType")
SELECT "moduleId",(CASE type WHEN 'ACTIVITY' THEN 'TERM_ACTIVITY' WHEN 'QUIZ' THEN 'EVALUATION'
ELSE 'ASSIGNMENT' END)::"ComponentKind",true,true,id,type FROM "Assessment" WHERE scope='MODULE';
INSERT INTO "Submission" (id,"assessmentId","studentId",content,status,"submittedAt",score,"gradedAt","updatedAt")
SELECT id||'-'||n,"subjectId"||'PRELIM-'||n||'ACTIVITY',"studentId",'Synthetic answer',
(CASE WHEN n<=8 THEN 'GRADED' ELSE 'SUBMITTED' END)::"StoredSubmissionStatus",now(),
CASE WHEN n<=8 THEN 8 END,CASE WHEN n<=8 THEN now() END,now()
FROM "Enrollment",generate_series(1,10) n;
ANALYZE;
