// GENERATED from the old view file pages/BlogPost.tsx (audit phase 5): text is verbatim; only decoration (icons, step
// numbers, the old in-page table of contents) was dropped. Typo fixes are listed in TYPO_FIXES (content/verbatim.ts).
import type { BlogPostDoc } from '../../types';

const post: BlogPostDoc = {
  "id": 15,
  "slug": "how-to-create-flashcards",
  "title": "How to Create Flashcards That Actually Stick",
  "excerpt": "Most flashcards fail because they test recognition, not recall. Here's how to use AI to generate the kind of active-recall cards that actually help you remember Biology definitions and Physics formulas under pressure.",
  "author": "Navya S",
  "authorRole": "Learning Designer",
  "authorInitials": "NS",
  "date": "Mar 19, 2026",
  "readTime": "10 min read",
  "category": "Technology",
  "featured": false,
  "image": "/images/blog/blog-15.png",
  "blocks": [
    {
      "t": "h2",
      "html": "Introduction"
    },
    {
      "t": "p",
      "html": "Most flashcards don't work. This is a surprisingly common opinion in cognitive science, and a surprisingly unpopular one among students. Let me explain why, and then let me tell you what <em>does</em> work - and how to get AI to generate it for you."
    },
    {
      "t": "p",
      "html": "The problem with most flashcards is simple: they test <strong>recognition</strong>, not <strong>recall</strong>. You look at a card that says \"Mitochondria\" on the front and \"Powerhouse of the cell\" on the back. You flip the card. You say \"yes, I knew that.\" You don't. You recognised it. Tomorrow, in the exam, nobody will show you the word \"Mitochondria\" - they'll ask you <em>which organelle produces ATP</em>, and your recognition-trained brain will freeze."
    },
    {
      "t": "p",
      "html": "Recall-based flashcards fix this. They force your brain to produce the answer from nothing. They're the difference between flashcards that feel productive and flashcards that actually move your marks."
    },
    {
      "t": "p",
      "html": "Here's how to use AI to generate them - and not mess it up."
    },
    {
      "t": "h2",
      "html": "The anatomy of a flashcard that works"
    },
    {
      "t": "p",
      "html": "A good flashcard has three properties. Miss any one of them and you've got a card that feels useful but isn't."
    },
    {
      "t": "h3",
      "html": "Property 1: It asks a question, not defines a term"
    },
    {
      "t": "p",
      "html": "Every flashcard should have a <em>question mark on the front</em>. This is the rule most students break."
    },
    {
      "t": "ul",
      "items": [
        "Front: \"Photosynthesis\" &nbsp;/&nbsp; Back: \"The process by which plants make food\"",
        "Front: \"What is photosynthesis, in one sentence?\" &nbsp;/&nbsp; Back: \"How plants use sunlight, water, and CO₂ to make glucose and oxygen.\""
      ]
    },
    {
      "t": "p",
      "html": "The first one tests whether you recognise a word. The second one tests whether you can produce a definition. Only the second is exam-ready."
    },
    {
      "t": "h3",
      "html": "Property 2: It has exactly one atomic concept"
    },
    {
      "t": "p",
      "html": "If the answer has three bullet points, you've got three flashcards pretending to be one. Break them up."
    },
    {
      "t": "ul",
      "items": [
        "Front: \"Describe the light-dependent reaction\" &nbsp;/&nbsp; Back: [5-line paragraph]",
        "Three cards: \"Where does the light-dependent reaction happen?\" · \"What does it produce?\" · \"What gets split in the process?\""
      ]
    },
    {
      "t": "p",
      "html": "Atomic cards are harder to write and 10× more effective to review. This is called the <em>minimum information principle</em> and it's one of the few things serious flashcard researchers all agree on."
    },
    {
      "t": "h3",
      "html": "Property 3: It's written in your own words"
    },
    {
      "t": "p",
      "html": "If the card sounds like it came from a textbook, it won't stick. If it sounds like <em>you</em> - with your phrasing, your examples, your weird little asides - it sticks like glue. Always rewrite AI-generated cards in your own voice before you save them."
    },
    {
      "t": "h2",
      "html": "The prompt that generates good flashcards"
    },
    {
      "t": "p",
      "html": "Here's the prompt I give students. It works with ChatGPT, Claude, Gemini, or the Ekluvyatutor inside Ekluvya. Paste your source material (a page of notes, a textbook section, a video transcript) and this prompt:"
    },
    {
      "t": "p",
      "html": "class=\"code-block\">From the material below, generate flashcards using these rules: 1. Each front is a QUESTION ending with a question mark. 2. Each answer tests RECALL (can I produce it from memory?), not RECOGNITION (do I recognise this word?). 3. Each card covers EXACTLY ONE atomic concept. If an answer has more than one idea, split into multiple cards. 4. Avoid \"define X\" style cards. Prefer \"why\", \"how\", \"what happens if\", \"what is the difference between\". 5. Include at least 20% \"application\" cards - questions that ask me to apply the concept to a new situation. 6. Output format: front|back, one card per line."
    },
    {
      "t": "p",
      "html": "The last rule - the 20% application cards - is the one that separates flashcards that get you through chapter tests from flashcards that get you through JEE. Rote recall isn't enough past a certain level. You need cards that ask you to <em>use</em> the idea."
    },
    {
      "t": "h2",
      "html": "Three types of cards you should always include"
    },
    {
      "t": "h3",
      "html": "1. The \"why\" card"
    },
    {
      "t": "p",
      "html": "Never just ask \"what is X?\" Also ask \"why is X the way it is?\" This is the card that reveals real understanding."
    },
    {
      "t": "ul",
      "items": [
        "<strong>Front:</strong> Why do noble gases have almost no chemical reactivity?",
        "<strong>Back:</strong> Their outermost electron shell is already full, so they don't need to gain, lose, or share electrons to stabilise."
      ]
    },
    {
      "t": "h3",
      "html": "2. The \"difference between\" card"
    },
    {
      "t": "p",
      "html": "Your brain stores ideas through contrast. For any concept you learn, find its nearest neighbour and make a comparison card."
    },
    {
      "t": "ul",
      "items": [
        "<strong>Front:</strong> What's the key difference between mitosis and meiosis?",
        "<strong>Back:</strong> Mitosis produces 2 identical cells (for growth/repair). Meiosis produces 4 genetically unique cells (for reproduction)."
      ]
    },
    {
      "t": "h3",
      "html": "3. The \"application\" card"
    },
    {
      "t": "p",
      "html": "The exam will not ask you to recite definitions. It will ask you to apply them to a situation you haven't seen before. Practice that skill on your flashcards."
    },
    {
      "t": "ul",
      "items": [
        "<strong>Front:</strong> A 2 kg object is pushed across a frictionless floor with 10N of force. What's its acceleration, and why?",
        "<strong>Back:</strong> 5 m/s². Because F = ma, so a = F/m = 10/2 = 5. Frictionless floor means no opposing force, so the net force equals the applied force."
      ]
    },
    {
      "t": "p",
      "html": "Ekluvya Flashcards · Auto-generated"
    },
    {
      "t": "h3",
      "html": "Flashcards per subtopic, with spaced repetition built in"
    },
    {
      "t": "p",
      "html": "Every Ekluvya lesson comes with auto-generated flashcards that follow all three rules - question format, atomic concepts, application cards. They're reviewed on a spaced schedule so you see each card just before you'd forget it. No extra apps, no manual entry."
    },
    {
      "t": "p",
      "html": "<a href=\"https://ekluvya.guru\">Try it free for 7 days →</a>"
    },
    {
      "t": "h2",
      "html": "The spaced repetition part - non-negotiable"
    },
    {
      "t": "p",
      "html": "Good flashcards are half the job. Reviewing them on the right schedule is the other half. Your brain forgets exponentially - you lose ~50% of new information within an hour if you don't reinforce it. Spaced repetition is the practice of reviewing cards right before you forget them, which strengthens the memory maximally."
    },
    {
      "t": "p",
      "html": "The simplest schedule that works:"
    },
    {
      "t": "ul",
      "items": [
        "<strong>Day 1:</strong> Learn the card. Review once after 20 minutes.",
        "<strong>Day 2:</strong> Review again.",
        "<strong>Day 4:</strong> Review again.",
        "<strong>Day 9:</strong> Review again.",
        "<strong>Day 20:</strong> Review again.",
        "<strong>Day 45:</strong> You probably know it for good."
      ]
    },
    {
      "t": "p",
      "html": "You can do this manually with index cards and a calendar. Or use an app like Anki. Or - and this is what most Ekluvya students do - use a platform that handles the scheduling for you while you just show up and review."
    },
    {
      "t": "h2",
      "html": "A practical week-one plan"
    },
    {
      "t": "p",
      "html": "If you're starting from zero tonight:"
    },
    {
      "t": "ul",
      "items": [
        "<strong>Day 1:</strong> Pick ONE chapter from ONE subject you're struggling with. Generate 15–20 flashcards using the prompt above. Humanise each one.",
        "<strong>Day 2:</strong> Review those cards for 10 minutes in the morning, 10 minutes before sleep.",
        "<strong>Day 3:</strong> Same. Add cards only if you learn new material.",
        "<strong>Day 7:</strong> If your 20 cards feel easy, add a second chapter. If not, keep grinding - don't add more."
      ]
    },
    {
      "t": "p",
      "html": "The discipline is not to add too much. 20 solid cards reviewed daily beat 200 cards reviewed never."
    },
    {
      "t": "h2",
      "html": "What flashcards can't do"
    },
    {
      "t": "p",
      "html": "Flashcards are for atomic facts and concepts. They are not for:"
    },
    {
      "t": "ul",
      "items": [
        "Long derivations (use worked examples instead)",
        "Problem-solving strategies (use actual practice problems)",
        "Essay writing (use outlines and rewrites)"
      ]
    },
    {
      "t": "p",
      "html": "Use the right tool for the right part of the job. Flashcards are superb for the 70% of every subject that is definitional and conceptual. For the remaining 30%, you'll need different methods. That's what the rest of this blog is for."
    },
    {
      "t": "h3",
      "html": "Open a New Door with Ekluvya by which your child gets:"
    },
    {
      "t": "ul",
      "items": [
        "All grades (Nursery - 12) and IIT/NEET foundation courses",
        "The power to choose a teacher, by topic",
        "Online flexibility and Netflix-like quality"
      ]
    },
    {
      "t": "p",
      "html": "<a href=\"https://ekluvya.guru/\">Start Your Child's Journey Today</a>"
    },
    {
      "t": "p",
      "html": "Education Study Tips Flashcards Spaced Repetition"
    }
  ]
};
export default post;
