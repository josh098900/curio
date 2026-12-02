import type { LegalSection } from "./LegalPage";

// A draft from Curio's design, for the developer to edit; text in [brackets] is still to be
// supplied. Changing what someone agrees to means a new TERMS_VERSION, and with it a migration
// and a way to accept again.

export const TERMS_INTRO = (
  <>
    <p>
      These terms are the agreement between you and Curio. They cover who can
      use Curio, what we expect from everyone who joins or hosts, and what
      happens if something goes wrong.
    </p>
    <p>
      Curio is a final-year university project, run by one student for a limited
      time. Curio itself costs nothing, and takes no payments.
    </p>
  </>
);

export const TERMS: LegalSection[] = [
  {
    id: "who-can-use-curio",
    title: "Who can use Curio",
    body: (
      <>
        <p>
          You must be 18 or over. Joining or hosting an activity, the group
          chats and registering a hostel also need a verified ID.
        </p>
        <p>
          You may have one account, and only for yourself. Don&apos;t make an
          account for anyone else, or pretend to be someone you aren&apos;t.
        </p>
      </>
    ),
  },
  {
    id: "your-account",
    title: "Your account and signing in",
    body: (
      <>
        <p>
          You sign in with Google or with a code we email you. Curio has no
          passwords, so keep your email account and your Google account secure:
          anyone who can read your email can sign in as you.
        </p>
        <p>
          Don&apos;t forward a sign-in email. Its link signs in whoever opens
          it. If you think someone else has used your account, tell us straight
          away.
        </p>
      </>
    ),
  },
  {
    id: "id-verification",
    title: "ID verification",
    body: (
      <>
        <p>
          Stripe checks a photo ID and a selfie for us. Curio never sees the
          images. It keeps the result, the date, whether you&apos;re 18 or over
          and your age band, such as 25–34, and a record of each check. The
          privacy notice says exactly what.
        </p>
        <p>
          You can try 3 times at once, and after that once more every 8 hours.
          If the check finds you&apos;re under 18, or you decline it,
          that&apos;s final: you can still browse, but not join, host or chat.
        </p>
        <p>
          While Curio is a student project, Stripe runs its checks in test mode,
          so no real check takes place. Use the test documents Stripe offers,
          never your own ID.
        </p>
      </>
    ),
  },
  {
    id: "activities",
    title: "Joining and hosting activities",
    body: (
      <>
        <p>
          Activities are small, in-person plans posted by travellers and by
          approved hostels. Before you join, you see only the area and roughly
          how far away it is. The exact meeting point and the group chat appear
          once you&apos;ve joined.
        </p>
        <p>
          If you host, describe your plan honestly, say if it will cost anything
          (such as a ticket or food), turn up, and cancel in Curio if your plans
          change.
        </p>
        <p>
          Curio doesn&apos;t organise activities or check them, beyond
          everyone&apos;s ID check. You choose what to join, and you can leave
          at any time.
        </p>
      </>
    ),
  },
  {
    id: "hostels",
    title: "Hostels on Curio",
    body: (
      <p>
        Hostel staff can apply to register their hostel. Once an admin approves
        it, its staff can post events as the hostel. Everyone signed in can see
        an approved hostel and its events, but not who applied or their contact
        details. Hostel staff follow these terms like everyone else.
      </p>
    ),
  },
  {
    id: "how-to-behave",
    title: "How to behave",
    body: (
      <>
        <p>Curio is for meeting people at activities. Please:</p>
        <ul>
          <li>be kind and respectful, at activities and in chats;</li>
          <li>
            meet in public places, and tell someone where you&apos;re going;
          </li>
          <li>keep other people&apos;s details to yourself.</li>
        </ul>
        <p>Don&apos;t:</p>
        <ul>
          <li>
            harass, threaten or abuse anyone, or post hateful or sexual content;
          </li>
          <li>use Curio for dating, selling, advertising or scams;</li>
          <li>
            copy people&apos;s profiles or activities in bulk, or try to get
            round Curio&apos;s safety features.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "reports",
    title: "Reports, suspensions and appeals",
    body: (
      <>
        <p>
          You can report an activity, a message or a person, and block anyone.
          Blocking hides you from each other both ways, without telling them,
          and takes each of you out of the other&apos;s upcoming activities.
        </p>
        <p>
          An admin reviews each report. They may remove a message or an
          activity, revoke someone&apos;s ID verification or suspend their
          account. Each decision about you comes with its reason, and you can
          appeal any of them within 30 days. While your account is suspended,
          you can still download your data or delete your account.
        </p>
      </>
    ),
  },
  {
    id: "deleting-your-account",
    title: "Deleting your account",
    body: (
      <p>
        You can delete your account at any time from your profile. Your profile
        and photos are deleted, your messages are kept without your name, any
        activities you were hosting are cancelled, and we ask Stripe to delete
        your ID check. Our backups keep a copy for up to 7 days, only for
        recovering from a failure.
      </p>
    ),
  },
  {
    id: "our-responsibility",
    title: "Our responsibility to you",
    body: (
      <>
        <p>
          Curio is a student project, offered as it is. We can&apos;t promise it
          will always be available or free of mistakes.
        </p>
        <p>
          Activities are arranged between the people who take part, so
          we&apos;re not responsible for what happens at them. Nothing in these
          terms limits any responsibility that the law doesn&apos;t allow us to
          limit.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: (
      <p>
        If we change these terms, we&apos;ll update the version and the date at
        the top of this page. If a change affects what you&apos;ve agreed to,
        we&apos;ll ask you to accept the new version before you carry on.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact us",
    body: <p>Email [contact email].</p>,
  },
];
