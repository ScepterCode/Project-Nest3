# Platform admin dashboard

`/dashboard/platform` is for the programme operator: everything across all
schools. It replaces the SQL-editor jobs.

| Tab              | What it does                                                                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview         | Totals, active people (7/30 days), the last 8 weeks, quiet schools (no activity for 14 days), and schools compared by submission rate and average grade                                  |
| Schools          | Every school with its admins, contact, people, classes and last activity; open one for its departments and classes, or suspend/reactivate it                                             |
| Tutors           | Every tutor's delivery: sessions logged, attendance, marking time, work waiting review (and overdue), written feedback, missed deadlines, with flags for who needs attention             |
| People           | Search anyone by name or email; change their role, move them to a school, send a password reset, disable or enable their account                                                         |
| Support          | Complaints, problems, questions and safeguarding concerns from anyone signed in (safeguarding first); reply as "Programme team", mark resolved or close                                  |
| Projects         | Every mentorship/fellowship production project with its team, milestones approved and work waiting for the mentor                                                                        |
| Nominations      | Learners nominated by tutors or school admins for mentorship or the fellowship, with their work, grades, attendance and consent; approve (needs guardian consent) or decline with a note |
| Rubric templates | Programme-wide marking guides: build one with the rubric builder and it is published to every tutor; withdraw or republish it; see how many assignments and schools use it               |
| Admin invites    | Create one-time school-admin codes (with a note), copy a ready-made invitation message, see who used each code, cancel unused ones                                                       |
| Announcements    | Send a notification to school admins, teachers, students or everyone, at one school or all; history of what was sent                                                                     |
| Health           | Database and file storage against the free plan's limits, the classes using the most storage, and the last daily backup                                                                  |

Suspending a school stops its student and teacher codes; its members keep
their accounts and work. Announcements arrive as "general messages", so
people who turned those off in their notification settings don't get them.

## Becoming a platform admin

Platform admins can see every school, so the role can only be given in the
Supabase **SQL Editor**, never from the website:

```sql
update public.users
set role = 'system_admin', onboarding_completed = true
where email = 'you@example.com';
```

Use an account that already exists (sign up normally first). Then sign out and
back in, and you land on the platform dashboard.

To remove someone's platform access, set their role back:

```sql
update public.users set role = 'student' where email = 'someone@example.com';
```

## Learner journey

- **Stages:** every learner is at Foundation, Mentorship, Art Fellowship or
  Alumni. Approving a nomination moves them on.
- **Guardian consent:** recorded on the learner's portfolio by their school
  admin (Users → Portfolio & consent) or a platform admin. A learner can't
  be approved for mentorship or the fellowship until consent is "granted".
  Changes are kept in the activity log.
- **Portfolios:** `/dashboard/portfolio/<learner>` shows all their work,
  grades, feedback, revision rounds, attendance and nominations, to the
  learner, their tutors, their school admin and platform admins. Tutors
  mark work as **featured** for showcase consideration.
- **Mentors and groups:** in People, make a tutor a **programme mentor**.
  Mentors can set a class's group type (Settings tab) to a mentorship or
  fellowship group; only learners at that stage can ask to join, from any
  school.

## Support requests

Everyone signed in has **Help & support** (life-buoy icon in the header):
a complaint, "something isn’t working", a question, a safeguarding
concern or something else, with an optional link to a screenshot. Only the
sender and platform admins can read it. Platform admins are notified of
every new request and reply (safeguarding as urgent) and answer from
**Support**; replies are signed "Programme team". Resolved requests reopen
if the sender replies; closed ones don’t take new messages.

## Production projects

For mentorship and fellowship groups. The group’s mentor starts a project
at `/dashboard/projects`, picks the team from the group (with roles such as
Director or Animator) and adds milestones (script, storyboard, animatic, …)
with due dates. The files stay on Google Drive, YouTube or Vimeo: the team
hands in each version as a link, and the mentor approves it or asks for
changes with a note. Every version and decision is kept. The team, the
mentor, team members’ tutors and school admins, and platform admins can see
a project.

## Programme viewers

Programme staff (for example NueLuks programme managers) can be given the
**programme viewer** role from **People → Manage → Role**. They sign in with
two-factor like platform admins and see `/dashboard/programme`: programme
totals, the last 8 weeks, and results and delivery per school (sessions,
attendance, marking time, overdue reviews, missed deadlines, tutors flagged).
They never see names, emails, the people search or any admin tools.

## Two-factor sign-in

The dashboard asks for a code from an authenticator app (Google
Authenticator, Microsoft Authenticator, Authy, 1Password). The first visit
shows a QR code to scan; after that, one 6-digit code per sign-in. The
database refuses platform actions from sessions that skipped this step.

This uses Supabase's TOTP multi-factor authentication, which is free and on
by default. If the dashboard says it can't start two-factor sign-in, check
**Authentication → Multi-factor** in Supabase.

Lost your phone? Remove the factor in Supabase (**Authentication → Users →**
your user → **Multi-factor**), then set it up again on your next visit.

## Activity log

Every change made from the dashboard (invites, suspensions, role changes,
moves, account disable/enable, password resets, announcements) is recorded
with who did it and when:

```sql
select a.created_at, u.email as by, a.action, a.target_type, a.target_id, a.details
from app_private.platform_audit a
left join public.users u on u.id = a.actor_id
order by a.created_at desc
limit 100;
```

## Signing in as a school admin or tutor

To see exactly what a school admin or tutor sees (to help them, or to check
something works), choose **Sign in as** next to their name in **Tutors**, **People**, or a
school's page (its school admins).
This browser switches to their account; an amber banner on every page shows
whose account you're in, with **Return to my account**.

- Only school admins and tutors, and only accounts that aren't disabled.
  Not learners, and not other platform admins.
- Anything you do is really done as them: classes you create, grades you
  give and messages you send show under their name.
- Start and end are in the activity log (`impersonation_started`,
  `impersonation_ended`).
- Returning doesn't ask for your two-factor code again. The way back lasts
  2 hours; after that, or after 30 idle minutes, or if you sign out while in
  their account, sign in to your own account again.
- Nothing is emailed to them, but their "last signed in" time changes.

## Programmes

Production projects run inside programmes. There are two kinds:

- **School programmes**, started by a school admin (or a platform admin) on
  the **Programmes** page: a name and one of the school's teachers as its
  mentor (they become a _school mentor_). Only that school's learners can
  join, with the programme's join code. The school admin can start and
  staff its projects. School admins can also make or remove mentors among
  their teachers from **Users → ⋯ → Make school mentor**.
- **Mentorship and fellowship programmes**, started by a platform admin with
  a mentor from any school (they become a _programme mentor_). Learners
  from every school join once they reach that stage.

The mentor gets a notification with the join code to share.

### Choosing schools, and how learners get in

When a platform admin starts a programme they choose the **schools taking
part** (the mentor's school, **selected schools** from a drop-down of every
school, or all schools) and **which learners** (anyone, or only those
selected for mentorship or the fellowship).

Every programme has a **join code**. The mentor and the admins of each
school taking part are notified with it, and school admins see the
programmes their school is in, with the code, on their Programmes page.
Learners enter the code under **Join a class** and the mentor accepts them;
learners from other schools, or below the stage, are turned away.

## Programmes hold classes (from November 2026)

A programme is now a container: its own name, description, the schools taking
part, an optional stage and a status. It holds any number of **classes**,
each run by its own **tutor** with its own join code; production projects run
in those classes. Existing programmes were moved over automatically (one
class each).

On **Programmes** (school admins: their school's; platform admins: all):

- **Start a programme**, optionally with its first class and tutor.
- Open one to **edit** it (name, description; for platform programmes the
  schools and stage), **add a new class** with a tutor, **add an existing
  class**, **change a class's tutor** or **remove a class** (it stays as an
  ordinary class; its projects are suspended).
- **Suspend** (no joining or handing in until resumed), **end** (closed for
  good, projects marked complete, everything kept) or **delete** (removes the
  programme and its projects; classes, learners and grades are kept).
- **Analytics** for managers: learners, tutors, schools, attendance,
  projects, milestones approved / waiting / overdue, review time, learners
  by school, and every project's progress. Platform admins see every
  programme; school admins see the ones they run. Admins of schools taking
  part, and tutors, can open a programme to see its classes and codes.

Projects can also be **suspended** and **deleted** from their settings.

## Programme managers, and partner-run programmes

A platform admin can make existing people (school admins or teachers)
**managers of a programme** from the programme's page (**Programme managers
→ Add a manager**). They keep their own login; their dashboard gains the
programme (teachers get a **Programmes** link; school admins see it under
Programmes). For that programme they can edit it, add or remove classes and
tutors, set which school each class serves, suspend or end it, and see its
analytics, and nothing else on the platform. Deleting a programme and
adding managers stay with platform admins.

**Classes in a multi-school programme can serve one school**: choose the
school when adding the class (or change it in the class list). Only that
school's learners can join it.

**Schools taking part** see their own figures on the programme's page:
their learners, attendance and project progress.

### Setting up a partner's programme (e.g. instructors teaching at 10 schools)

1. **The partner's organisation** gets its own institution: send its lead an
   admin invite (Admin invites). They become its school admin.
2. **Their instructors** sign up with the organisation's teacher code (or the
   lead adds them on Users and sends set-up links). They belong to the
   organisation, not to the schools.
3. **Each school** is its own institution with its own admin; its learners
   belong to it.
4. **You** start a platform programme for those schools (Programmes → Start
   a programme → Selected schools) and add the partner's lead as a
   **programme manager**.
5. **The lead** adds one class per school ("For School A learners only"),
   each run by one of their instructors (one instructor can run classes at
   several schools), and shares each code with that school.
