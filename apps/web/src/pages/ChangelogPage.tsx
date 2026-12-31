import { PublicPageLayout } from '../components/PublicPageLayout'

interface ChangelogEntry {
  date: string
  phase: string
  title: string
  description: string
  commitUrl?: string
  commitHash?: string
}

const ENTRIES: ChangelogEntry[] = [
  {
    date: '2026-12-30',
    phase: 'Practice',
    title: 'You decide what is public',
    description:
      'A result gets its public page when you press Share, not before. Links you sent earlier need you to share that result again. Settings can now make your whole profile private.',
  },
  {
    date: '2026-12-30',
    phase: 'Practice',
    title: 'Your day ends at your midnight',
    description:
      "Today's kata, your streak and your week used to follow UTC, so an evening kata in Mexico counted for tomorrow. They now follow the time zone of your browser.",
  },
  {
    date: '2026-12-30',
    phase: 'Practice',
    title: 'Room for the long katas',
    description:
      'Choose a kata now goes up to 45 minutes. The whiteboard katas all ran longer than the old limit, so nobody could open one. Engawa also fits a phone now, and says so when the sandbox is down instead of blaming your code.',
  },
  {
    date: '2026-11-05',
    phase: 'Self-hosted',
    title: 'The playground runs code for members only',
    description:
      'Engawa used to run code for anyone, signed in or not, on a sandbox that shares its host with your data. Running a snippet now needs a sign-in. Visitors still see the editor.',
  },
  {
    date: '2026-11-03',
    phase: 'Practice',
    title: 'Every kata counts toward your belt',
    description:
      'Security, testing, devops, algorithms and most SQL katas counted toward no topic cluster, so they did nothing for your belt. Every kata now names its topics from one shared list, and the belt follows thirteen clusters instead of seven. Katas you already did count too.',
  },
  {
    date: '2026-11-03',
    phase: 'Practice',
    title: 'More five-minute katas',
    description:
      'Nine new short katas for the days you have five minutes: predict what TypeScript and SQL print, put together a retry and a groupBy from shuffled lines, and find the cause in a Python traceback, a connection pool log and a slow page’s query log.',
  },
  {
    date: '2026-11-03',
    phase: 'Practice',
    title: 'Read the evidence',
    description:
      'Some short katas now hand you a stack trace or a query plan instead of code. Tap the line that shows the cause and say what it tells you. When more than one line points at the same cause, any of them counts.',
  },
  {
    date: '2026-11-03',
    phase: 'Practice',
    title: 'A fix has to pass',
    description:
      'Bug-fix katas now have Run tests under the editor, so you can check your fix before you send it. And a fix that fails the tests is not a fix: it gets needs work, whatever the explanation. The broken code no longer comments on its own bug.',
  },
  {
    date: '2026-11-02',
    phase: 'Practice',
    title: 'Put the code in order',
    description:
      'A new kind of kata hands you the lines of a function, shuffled, with a near miss or two that do not belong. Tap the ones you need into order and say why. Whether the order works is checked exactly, and the sensei grades how you chose. The first one is a binary search.',
  },
  {
    date: '2026-11-02',
    phase: 'Practice',
    title: 'Katas at your level',
    description:
      'The level you set in Settings now shapes the kata itself, not only which ones you get. A junior kata spells out the constraints; a senior one leaves some out and hands you a trade-off to choose and defend. The sensei grades against the same bar.',
  },
  {
    date: '2026-11-02',
    phase: 'Practice',
    title: 'Predict the output',
    description:
      'A new kind of kata shows a short snippet and asks what it prints, and why. Whether your output matches is checked exactly, not guessed, and the sensei grades the reasoning behind it. The real output appears with the verdict. The first one is about who speaks first in the event loop.',
  },
  {
    date: '2026-11-02',
    phase: 'Practice',
    title: 'Choose a kata',
    description:
      "Beside today's kata, Choose a kata asks how long you have, 5, 10 or 20 minutes, a type and a language, and offers up to three katas with the first one ready to start. It remembers what you asked last time, and today's kata is never among them, so the surprise stays a surprise. Doing one no longer closes today's kata.",
  },
  {
    date: '2026-11-02',
    phase: 'Practice',
    title: 'Rating a kata, out of the way',
    description:
      'The questions after a kata moved behind one "Rate this kata" link, so the result stays the result. Each answer still saves when you tap it, and the note shows how many of its 1000 characters are left.',
  },
  {
    date: '2026-11-02',
    phase: 'Identity',
    title: 'The sensei, on paper',
    description:
      'A paper sensei now sits with you while your work is reviewed and beside the verdict. It looks the same whatever the verdict, so it never gives the result away.',
  },
  {
    date: '2026-11-01',
    phase: 'Recognition',
    title: 'Your dojo',
    description:
      'Belts is now a room of your own. What you earned sits in it, your belts carry their dates, and the page shows what the next belt asks for.',
  },
  {
    date: '2026-11-01',
    phase: 'Identity',
    title: 'One rail, every screen',
    description:
      'Signed-in screens share a new rail and bottom navigation. History gets search and outcome filters, and Settings saves each change on its own and keeps your choices when a save fails.',
  },
  {
    date: '2026-10-30',
    phase: 'Identity',
    title: 'The app, on paper',
    description:
      "The dashboard, history, belts, settings, the kata picker, evaluation and results, scrolls and the admin now share the look of the public pages: the Paper Gate in the sidebar and on a new header for phones, plain headlines, and sections divided by rules instead of cards. Nothing moved, and today's kata still comes first.",
  },
  {
    date: '2026-10-30',
    phase: 'Identity',
    title: 'The public pages, on paper',
    description:
      'The landing, the invitation, sign-in, the error pages, the legal pages, this changelog, open source, public profiles and shared results now share one look, laid out for a phone first: the Paper Gate, large plain headlines and sections divided by rules instead of cards. The landing leads with how to get in, sign in or ask for an invitation, before what the instance offers.',
  },
  {
    date: '2026-10-29',
    phase: 'Identity',
    title: 'A paper gate, two themes',
    description:
      'The logo is now the Paper Gate, cut from four pieces of paper, on the app icon, the favicon and the share cards. Dojo comes in Washi and Sumi only: the Slate Indigo theme is gone, and if you had picked it, Dojo follows your system setting again.',
  },
  {
    date: '2026-10-20',
    phase: 'Recognition',
    title: 'Your practitioner on your profile',
    description:
      'Your public profile now shows your practitioner and the pieces you earned, with their dates. Sensei Approved is retired because it rewarded a verdict; if you already have it, it stays, marked Legacy.',
  },
  {
    date: '2026-10-20',
    phase: 'Recognition',
    title: 'Your practitioner',
    description:
      "Belts now has a pixel practitioner you dress yourself. Pieces come from showing up: your first kata, three and seven practice days, coming back after a week away, and a Día de Muertos season. Any verdict counts, and a new piece shows up after the kata that earned it.",
  },
  {
    date: '2026-10-20',
    phase: 'Recognition',
    title: 'Every verdict counts toward your belt',
    description:
      "A kata that ends in Needs work now counts as practice, for your belt and for milestones like First kata. Only a session that ended without an evaluation is left out. Your public profile shows your milestones again, and its pass rate is now passes over every evaluated kata.",
  },
  {
    date: '2026-10-19',
    phase: 'Practice',
    title: 'Feedback in one tap',
    description:
      "After a kata, two quick questions sit right above Done: was the time limit right, and how was the sensei's review. Each tap is saved on the spot, so leaving never loses a vote. Clarity and a note are one tap further, under More feedback.",
  },
  {
    date: '2026-10-19',
    phase: 'Practice',
    title: 'The answer, right where the sensei finishes',
    description:
      "When the sensei finishes, the screen becomes your result instead of jumping to another page. On a point kata you see the line you tapped and your why, then the answer and why it is the answer. The sensei's notes no longer show up as raw tags while it writes. Done takes you home; one more kata and share sit beside it.",
  },
  {
    date: '2026-10-19',
    phase: 'Mobile',
    title: 'Settings, sized for thumbs',
    description:
      'On a phone every pill, input and button in Settings is now big enough to tap, and the weekly goal fits on one row. Selected options read the same as the katas page. Debugging and SQL join the interests, so they can steer today\'s kata.',
  },
  {
    date: '2026-10-19',
    phase: 'Practice',
    title: "Your preferences shape today's kata",
    description:
      "Skill level and interests in Settings now steer today's kata too, not only Advanced. The less randomness you set, the more often today's surprise lands on your topics and your level. It still stays the same all day.",
  },
  {
    date: '2026-10-19',
    phase: 'Mobile',
    title: 'The rest of admin, on a phone',
    description:
      'Scrolls, Invitations and the error log now list their entries as cards below tablet width, with every action big enough to tap. An error card opens its stack and context in place. Health keeps its cards and gets bigger Refresh and Reprovision buttons.',
  },
  {
    date: '2026-10-19',
    phase: 'Mobile',
    title: 'Admin works on a phone',
    description:
      'Below tablet width, /admin swaps its sidebar for a bottom bar with the five sections and a top bar back to the dojo. The katas list becomes cards you tap to edit, and the kata forms pin Cancel and Save to the bottom. The playground header now shows the kata link on a phone, and Sign in is big enough to tap.',
  },
  {
    date: '2026-10-19',
    phase: 'Mobile',
    title: 'Run within thumb reach on a phone',
    description:
      'On a phone the playground keeps one row of selectors at the top and puts Run, Ask the sensei and the run status in a bar at the bottom. Every control is big enough to tap, and the toolbar no longer wraps over the editor.',
  },
  {
    date: '2026-10-19',
    phase: 'Practice',
    title: 'Advanced: set the constraints, get one kata',
    description:
      'When today\'s kata is not what you want, the katas page now asks for how long, a type and a language, and starts one kata inside them. No mood picker and no list of three to choose from. Your level, interests and weekly goal live in Settings.',
  },
  {
    date: '2026-10-19',
    phase: 'Practice',
    title: "Today's kata, one tap away",
    description:
      'The dashboard holds a five-minute kata picked for you today. You see how long it is, not what it is, so there is nothing to skip; one tap opens it. Once it is done, One more kata gives you another. The welcome on your first visit starts it too.',
  },
  {
    date: '2026-10-19',
    phase: 'Practice',
    title: 'Spot the bug in five minutes',
    description:
      'A new kind of kata built for a phone: read a few lines, tap the one with the bug, and say why in two or three sentences. The sensei grades the why. Three ship with the seed to start; rerun it after upgrading.',
  },
  {
    date: '2026-10-19',
    phase: 'Mobile',
    title: 'Dojo on your home screen',
    description:
      'Add dojo to your phone\'s home screen and it opens like an app: full screen, no browser bar. Screens now respect the notch and the home indicator, and full-height screens no longer slide under the address bar. It still needs a connection, because the sensei does.',
  },
  {
    date: '2026-10-15',
    phase: 'Brand',
    title: 'A new mark: the open gate',
    description:
      'The torii is gone. Dojo now has the Open Gate mark, drawn in vermillion next to the dojo_ wordmark in the nav, the sidebar and the sign-in screens. Sumi (dark) and Washi (light) are the brand themes; Slate Indigo is still there if you prefer it, under Settings. The favicon, the home-screen icon and the preview that shows when you share a link now use the same mark, and the share card for a session follows the Sumi palette.',
  },
  {
    date: '2026-10-02',
    phase: 'Self-hosted',
    title: 'Dojo is self-hosted open source',
    description:
      'There is no hosted service. You run an instance for yourself, your friends or your team, and whoever runs it owns its invitations, its data and its LLM bill. This release makes that path real: a fresh install now loads the katas, there is an operator runbook for upgrades, backups and secrets, the security page describes what the code does, and mail never goes out from an address the operator does not own.',
  },
  {
    date: '2026-06-20',
    phase: 'Phase 1',
    title: 'The five-language scroll set is live',
    description:
      'Go joins Ruby, Python, Rust, and TypeScript — five language crash-courses, free, no account needed to start. Every kata runs your code in a real sandbox and tells you the truth. The set we committed to is complete.',
  },
  {
    date: '2026-06-19',
    phase: 'Phase 1',
    title: 'Scrolls, reshaped',
    description:
      'The catalog now shows where you stand and lets you start anything; each scroll opens with a contract — what it is, who it\'s for, how long it takes. Jump to any lesson, freely. No streaks, no badges, no percentage hero. Clarity and free choice, not dopamine.',
  },
  {
    date: '2026-06-08',
    phase: 'Phase 1',
    title: 'Crash-course scrolls — the language you already half-know',
    description:
      'A new format for experienced developers: a language\'s idioms and peculiarities, taught as deltas from the model you already hold — not the fundamentals you don\'t need. Every concept is drilled in a real sandbox kata, never just read about. Proven on Ruby first; Python, Rust, and TypeScript followed.',
  },
  {
    date: '2026-03-22',
    phase: 'Phase 1',
    title: 'Public pages and legal foundation',
    description:
      'Terms of service, privacy policy, changelog, and open source transparency pages. The product now has a complete public face — legal and philosophical. The honor code gets its own accent card because it deserves one.',
  },
  {
    date: '2026-03-22',
    phase: 'Phase 0→1',
    title: 'Security hardening and invitation system',
    description:
      'CSP headers, beforeunload on active kata, error boundaries, 404 page with personality. Invitation system: create tokens, gate new users, redeem flow. Admin can now manage katas and invitations. The dojo has a door — and a lock.',
  },
  {
    date: '2026-03-22',
    phase: 'Phase 0',
    title: 'Branding, logo, and visual identity (since replaced by Open Gate)',
    description:
      'The torii gate mark, dojo_ wordmark with blinking cursor, favicon, OG image. Landing page redesign with terminal demo. The product stopped looking like a prototype and started looking like a product.',
  },
  {
    date: '2026-03-21',
    phase: 'Phase 0',
    title: 'Bearer token auth migration',
    description:
      'Replaced cross-domain cookies with Authorization Bearer headers. Server-side sessions unchanged — only the transport changed. Eliminated CORS cookie complexity and cross-subdomain fragility.',
  },
  {
    date: '2026-03-21',
    phase: 'Phase 0',
    title: 'Production deploy on Hetzner',
    description:
      'Kamal 2 deployment with Cloudflare Tunnel. CI/CD via GitHub Actions. Auto-migration on startup. The dojo is live — not just locally.',
  },
  {
    date: '2026-03-21',
    phase: 'Phase 0',
    title: 'Core loop complete',
    description:
      'The full kata cycle works end to end: day start ritual, kata selection, timed code/chat/whiteboard kata, sensei evaluation with streaming, verdict, and results. 16 hand-crafted katas seeded. Dashboard with streak tracking and activity heatmap.',
  },
]

export function ChangelogPage() {
  return (
    <PublicPageLayout>
      <div className="max-w-180 mx-auto px-4 md:px-0 pt-12 pb-20 md:pt-24 md:pb-28">
        <p className="paper-eyebrow mb-4">Changelog</p>
        <h1 className="paper-display">What we shipped.</h1>
        <p className="font-sans text-primary text-base md:text-lg mt-5">
          Sprint by sprint. No marketing. Just done.
        </p>
        <p className="paper-body text-sm md:text-[15px] mt-3 mb-10">
          This is the dojo project&apos;s own history. Which release an instance runs is up to its operator.
        </p>

        <div className="flex flex-col">
          {ENTRIES.map((entry) => (
            <Entry key={entry.title} entry={entry} />
          ))}
        </div>

        <p className="paper-note mt-4 inline-flex items-center">
          More history coming.
          <span className="animate-cursor text-accent ml-0.5" aria-hidden>_</span>
        </p>
      </div>
    </PublicPageLayout>
  )
}

function Entry({ entry }: Readonly<{ entry: ChangelogEntry }>) {
  const phaseColor = phaseColorClass(entry.phase)
  return (
    <article className="border-t border-border pt-8 pb-8 md:pb-9">
      <div className="flex items-baseline gap-3 mb-3">
        <time className="font-mono text-[13px] text-secondary tabular-nums">{entry.date}</time>
        <span className={`paper-eyebrow ${phaseColor}`}>{entry.phase}</span>
      </div>
      <h2 className="font-sans font-bold text-primary text-xl md:text-2xl leading-tight tracking-tight mb-3">
        {entry.title}
      </h2>
      <p className="paper-body">{entry.description}</p>
      {entry.commitUrl && entry.commitHash && (
        <a
          href={entry.commitUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="paper-eyebrow inline-block mt-3 text-accent-text hover:underline"
        >
          → view commit {entry.commitHash.slice(0, 7)}
        </a>
      )}
    </article>
  )
}

function phaseColorClass(phase: string): string {
  if (phase.includes('Phase 1') || phase.includes('Phase 2') || phase === 'Self-hosted') return 'text-accent-text'
  return 'text-secondary'
}
