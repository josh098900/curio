import type { LegalSection } from "./LegalPage";

// A draft from Curio's design, for the developer to edit; text in [brackets] is still to be
// supplied. It names every service that handles personal data, and says how long each kind of
// data is kept, as the clean-up jobs keep it.

export const PRIVACY_INTRO = (
  <>
    <p>
      This notice explains what Curio collects about you, why, which services
      help us handle it, how long we keep it, and your rights.
    </p>
    <p>
      Curio is a final-year university project, run by one student, who is
      responsible for your data (the data controller). You can reach them at
      [contact email].
    </p>
  </>
);

const SERVICES: [string, string][] = [
  [
    "Supabase",
    "Stores your account, profile, activities and messages, and handles signing in",
  ],
  [
    "Vercel",
    "Hosts the Curio website, and works out roughly where your connection is from its IP address",
  ],
  ["Stripe", "Runs the ID check, with Stripe Identity"],
  ["Resend", "Sends sign-in codes and other emails from Curio"],
  ["Mapbox", "Shows maps and finds the places you search for"],
  [
    "Sentry",
    "Records errors so we can fix them, without your personal details",
  ],
  [
    "Cloudflare",
    "Checks that whoever asks for a sign-in code isn't a bot (Turnstile)",
  ],
  [
    "Google",
    "Signs you in, if you choose Continue with Google, and shows the way to a meeting point, if you press Directions",
  ],
];

export const PRIVACY: LegalSection[] = [
  {
    id: "what-we-collect",
    title: "What we collect",
    body: (
      <ul>
        <li>
          Your account: your email address, and how you sign in (Google or a
          code by email). If you use Google, Google also shares your name and
          the link to your Google profile picture, which are kept with your
          sign-in account but not shown on Curio.
        </li>
        <li>
          Your profile: your display name, a photo if you add one, your home
          country, the languages you speak and your bio. Also your declaration
          that you&apos;re 18 or over, and which version of these documents you
          accepted, and when.
        </li>
        <li>
          What you do on Curio: the activities you create, join or leave, and
          your messages in their group chats.
        </li>
        <li>Your stay, if you set one: the hostel and your dates.</li>
        <li>
          Where to look for activities: the city your internet connection seems
          to be in, a place you search for, or your device&apos;s location, only
          when you choose Use my location, which can also move the map when you
          set a meeting point or a hostel&apos;s location. Curio never stores
          any of these, only the pin you place.
        </li>
        <li>
          Reports and blocks you make, and any moderation decisions about your
          account.
        </li>
        <li>
          If you apply to register a hostel: the hostel&apos;s details, the
          contact details you give, and that you work there.
        </li>
        <li>
          Technical details: the services that run Curio record each
          request&apos;s IP address and browser, and your signed-in sessions, to
          keep Curio working and secure.
        </li>
      </ul>
    ),
  },
  {
    id: "your-id-check",
    title: "What we keep from your ID check",
    body: (
      <>
        <p>
          Stripe checks your photo ID and a selfie. Curio never receives the
          images. It keeps the result (verified, or not, and why not), the date
          you were verified, whether you&apos;re 18 or over, and your age band,
          such as 25–34. Stripe tells Curio your date of birth, which is used
          only to work out the band and is never stored.
        </p>
        <p>
          Curio also keeps a record of each check you start: Stripe&apos;s
          reference for it, how it went, and the reason if it failed, such as an
          expired document.
        </p>
        <p>
          While Curio is a student project, Stripe runs its checks in test mode,
          so no real ID or selfie is checked.
        </p>
        <p>
          When you delete your account, we ask Stripe to delete your
          verification data too.
        </p>
      </>
    ),
  },
  {
    id: "why",
    title: "Why we use it",
    body: (
      <ul>
        <li>
          To run your account and the activities you join or host, as our
          agreement with you needs (contract).
        </li>
        <li>
          For the ID check, which uses biometric data: only with your explicit
          consent, which Stripe asks for before the check. Declining is final.
        </li>
        <li>
          To show what&apos;s on near you, and to find the places you search
          for, which Mapbox sees (legitimate interests). Your device&apos;s
          location is used only if you allow it (consent).
        </li>
        <li>
          To show maps, which come from Mapbox: only if you agree when the first
          one opens (consent).
        </li>
        <li>
          To keep people safe, through reports, blocks, moderation and limits on
          how often things can be done (legitimate interests).
        </li>
        <li>
          To find and fix errors, from reports that carry no personal details
          (legitimate interests).
        </li>
      </ul>
    ),
  },
  {
    id: "who-sees-what",
    title: "Who sees what",
    body: (
      <>
        <p>
          Other people on Curio see your display name, photo, bio, home country,
          languages, age band and whether your ID is verified. They never see
          your email address or your exact age.
        </p>
        <p>
          Activities show only an approximate area until you join. The exact
          meeting point, and who else is going, are shown only to the people
          taking part. People you&apos;ve blocked, and people who&apos;ve
          blocked you, don&apos;t see each other.
        </p>
        <p>
          If you press Directions, Google Maps opens with that exact point, and
          Google may use your location to show the way, under its own privacy
          policy. Curio sends it nothing about you, and nothing before you
          press.
        </p>
        <p>
          Curio&apos;s admin can see everything Curio holds about you, including
          your ID check result, reports and account status, but uses it only to
          moderate and to run Curio.
        </p>
      </>
    ),
  },
  {
    id: "services",
    title: "Services that help run Curio",
    body: (
      <>
        <ul>
          {SERVICES.map(([name, role]) => (
            <li key={name}>
              <strong>{name}</strong>: {role}.
            </li>
          ))}
        </ul>
        <p>
          Several of these companies are based in the United States, so your
          data may be handled there. [How each transfer is protected, such as
          the UK&apos;s data bridge or the company&apos;s data protection terms,
          is to be confirmed.]
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies and storage",
    body: (
      <>
        <p>
          Apart from its maps, Curio uses only what it needs to work: a cookie
          that keeps you signed in, set when you sign in, and Cloudflare&apos;s
          check on the sign-in page. If you choose a light or dark theme, your
          browser remembers it. There are no advertising cookies.
        </p>
        <p>
          Curio&apos;s maps come from Mapbox, and we ask before the first one
          opens. Mapbox then sees the map areas you view, which show it roughly
          where you are if you use your location, and the streets round the
          meeting points you open. It also keeps a random ID and copies of those
          areas in your browser, which stay there after you sign out, and uses
          the ID to measure how its maps are used.
        </p>
        <p>
          To take back your agreement, clear Curio&apos;s site data in your
          browser. That removes the ID and the copies, and signs you out, but
          doesn&apos;t reach what Mapbox has already received. We&apos;ll ask
          again before another map opens.
        </p>
      </>
    ),
  },
  {
    id: "how-long",
    title: "How long we keep things",
    body: (
      <ul>
        <li>
          Your account, profile, photos, ID check result and the record of each
          check, blocks, and the activities you&apos;ve hosted or joined: until
          you delete your account, or the project ends. A photo you replace or
          remove stays in your private folder, which only you can read, until
          you add another or delete your account.
        </li>
        <li>
          An activity&apos;s exact meeting point: until 24 hours after it ends.
        </li>
        <li>Group chat messages: 30 days after the activity ends.</li>
        <li>Notifications: 90 days.</li>
        <li>Your stay: until your check-out date has passed.</li>
        <li>A sign-up that&apos;s never confirmed: 24 hours.</li>
        <li>
          The log of sign-ins, which has your email address in it, and your name
          if you sign in with Google: 24 hours.
        </li>
        <li>
          A hostel application: while the hostel is listed, or, if it&apos;s
          turned down, until the project has been assessed.
        </li>
        <li>
          The request logs of Supabase and Vercel, which run Curio: a day at
          most.
        </li>
        <li>
          Reports, appeals and the admins&apos; record of their actions: until
          the project has been assessed.
        </li>
        <li>
          Backups: encrypted, for 7 days. A deleted account can stay in a backup
          for up to 7 days, which is used only to recover from a failure.
        </li>
      </ul>
    ),
  },
  {
    id: "your-rights",
    title: "Your rights",
    body: (
      <>
        <ul>
          <li>See and download your data, from your profile.</li>
          <li>Correct your profile at any time.</li>
          <li>Delete your account, from your profile.</li>
          <li>Object to, or ask us to limit, how we use your data.</li>
        </ul>
        <p>
          To use any of these, or if you&apos;re unhappy with how we&apos;ve
          handled your data, contact us. You can also complain to the
          Information Commissioner&apos;s Office (ICO), at ico.org.uk.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to this notice",
    body: (
      <p>
        If we change this notice, we&apos;ll update the date at the top of this
        page. A change that matters also gets a new version, and we&apos;ll tell
        you about it.
      </p>
    ),
  },
];
