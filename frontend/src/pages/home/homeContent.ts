/**
 * Copy and static data of the OLD landing page ("/"), ported verbatim from the old site:
 * pages/BannerCarousel, ChooseUs, Courses, Providers, Pricing, CTA and components/StatsBar,
 * FeaturesSection, SampleLessonsSection, DirectorsSection, TestimonialsSection, NewsletterBanner,
 * FloatingActionButtons, Footer and seo/routeMeta + seo/schema.
 * Images keep their old public paths (/images/...).
 */

export const SITE_URL = 'https://ekluvya.guru';

export const HOME_META = {
  title: 'Ekluvya — Empowering Every Student to Learn & Succeed',
  description:
    "Ekluvya is India's first educational OTT platform. Learn from the country's best teachers with courses built for every stage of school.",
};

export const SAME_AS = [
  'https://www.facebook.com/share/16uQVsSyUB/?mibextid=wwXIfr',
  'https://x.com/LearnLykEkluvya',
  'https://www.linkedin.com/company/ekluvya-guru/',
  'https://www.youtube.com/@ekluvya2801',
  'https://www.instagram.com/ekluvya.guru?igsh=OHlueDQwZ295d2c3',
];

export const SOCIAL = [
  { label: 'Facebook', url: SAME_AS[0] },
  { label: 'Twitter', url: SAME_AS[1] },
  { label: 'LinkedIn', url: SAME_AS[2] },
  { label: 'YouTube', url: SAME_AS[3] },
  { label: 'Instagram', url: SAME_AS[4] },
] as const;

export const CONTACT = {
  phone: '+91 7815997070',
  email: 'support@ekluvya.guru',
  company: 'M/s Kenexcel Software Pvt. Ltd',
  whatsapp: '919247584861',
  playStore: 'https://play.google.com/store/apps/details?id=com.ekluvya.android',
  appStore: 'https://apps.apple.com/us/app/ekluvya/id6746069679',
};

/** Old EducationalOrganization + WebSite JSON-LD (logo now the brand master). */
export const orgSchema = () => ({
  '@context': 'https://schema.org',
  '@type': 'EducationalOrganization',
  name: 'Ekluvya',
  url: SITE_URL,
  logo: `${SITE_URL}/brand/icon-512.png`,
  sameAs: SAME_AS,
  contactPoint: { '@type': 'ContactPoint', email: CONTACT.email, contactType: 'customer support' },
});
export const webSiteSchema = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Ekluvya',
  url: SITE_URL,
});

export const BANNER_SLIDES = [
  { id: 'slide-1', image: '/images/banner-slide-1.webp', alt: 'Ekluvya JEE Banner' },
  { id: 'slide-2', image: '/images/banner-slide-2.webp', alt: 'Ekluvya NEET Banner' },
];

export const BANNER_FEATURES = [
  {
    title: 'Rich Course Library',
    desc: 'Access 30,000+ video lessons across subjects for Nursery to IIT & NEET.',
  },
  {
    title: 'Expert Faculty Team',
    desc: 'Learn from IIT & experienced educators with 50+ collective years of teaching.',
  },
  {
    title: 'Learn on Any Device',
    desc: 'Seamless experience on mobile, tablet, and desktop even offline on the app.',
  },
  {
    title: 'School Partnerships',
    desc: 'Integrated with 200+ schools for blended-learning programmes.',
  },
];

export const STATS_BAR = [
  { value: '30,000+', label: 'Video Lessons' },
  { value: '6', label: 'Premium Content Providers' },
  { value: '₹15', label: 'Per Day Only' },
];

export const CHOOSE_US = [
  { value: '48.5k', label: 'Student Enrolled' },
  { value: '250+', label: 'Instructors' },
  { value: '99%', label: 'Satisfaction' },
];

export const FEATURES = [
  {
    title: 'Rich Course Library',
    desc: 'Access 30,000+ video lessons across subjects for Nursery to IIT & NEET.',
  },
  {
    title: 'Expert Faculty',
    desc: 'Learn from IIT & experienced educators with 50+ collective years of teaching.',
  },
  {
    title: 'Learn on Any Device',
    desc: 'Seamless experience on mobile, tablet, and desktop even offline on the app.',
  },
  {
    title: 'Proven Results',
    desc: 'Students see measurable improvement within 4 weeks of consistent learning.',
  },
  {
    title: 'Smart Practice',
    desc: "Adaptive quizzes and mock tests tailored to each student's learning gaps.",
  },
  {
    title: 'School Partnerships',
    desc: 'Integrated with 200+ schools for blended-learning programmes.',
  },
];

export const PROVIDERS = [
  {
    name: 'T.I.M.E.',
    sub: 'Triumphant Institute of Management Education Pvt. Ltd.',
    logo: '/images/time.png',
  },
  { name: 'Ratna Sagar', sub: 'P. Ltd.', logo: '/images/ratnasagar.png' },
  { name: 'tutorix', sub: 'Your Virtual Guru', logo: '/images/tutorix.png' },
  { name: 'tutorac academy', sub: '', logo: '/images/tutorac.png' },
  { name: 'AhaGuru', sub: '', logo: '/images/ahaguru.png' },
];

const S3 = 'https://ekluvyaseo-landing.s3.ap-south-1.amazonaws.com/landing-page-videos';
export const SAMPLE_LESSONS = [
  {
    title: 'Polynomials',
    duration: '09:17',
    image: '/images/maths-image.jpg',
    video: `${S3}/maths-video.mp4`,
    desc: 'Learn how to work with polynomials, including addition, subtraction, multiplication, and factorization. Perfect for Grade 10 students and competitive exams.',
  },
  {
    title: "Newton's Laws of Motion",
    duration: '04:31',
    image: '/images/physics-image.jpg',
    video: `${S3}/physics-video.mp4`,
    desc: "Master Newton's three laws of motion with practical examples and animations.",
  },
  {
    title: 'Sexual Reproduction in Flowering Plants',
    duration: '41:52',
    image: '/images/biology-image.jpg',
    video: `${S3}/biology-video.mp4`,
    desc: 'Explore the human digestive system in detail.',
  },
  {
    title: 'Organic Chemistry Basics',
    duration: '13:19',
    image: '/images/chemistry-image.jpg',
    video: `${S3}/chemistry-video.mp4`,
    desc: 'Introduction to organic chemistry including hydrocarbons and functional groups.',
  },
  {
    title: 'Mega Memory Techniques',
    duration: '09:04',
    image: '/images/mega-memory-image.jpg',
    video: `${S3}/mega-memory-video.mp4`,
    desc: 'Learn powerful memory techniques to remember anything faster.',
  },
  {
    title: 'Winning Habits of Successful Students',
    duration: '12:26',
    image: '/images/english.png',
    video: `${S3}/english-video.mp4`,
    desc: 'Discover the beauty of English poetry.',
  },
];

export const TESTIMONIALS = [
  {
    name: 'Priya Rao',
    role: 'Parent, Hyderabad',
    quote:
      "My daughter's grades improved from C to A in just 3 months. The animated lessons make even complex topics feel like stories.",
  },
  {
    name: 'Arjun Patel',
    role: 'JEE Aspirant, Warangal',
    quote:
      'Finally a platform where I can choose my own teachers! The IIT prep content is on par with any coaching center, but at a fraction of the cost.',
  },
  {
    name: 'Satya Murthy',
    role: 'Parent, Vizag',
    quote:
      "The personalized learning approach has made a huge difference in my child's confidence and performance.",
  },
  {
    name: 'Rajesh Nair',
    role: 'Parent, Kochi',
    quote:
      "The Happiness Factory course changed how my son approaches challenges. Ekluvya teaches what schools simply don't.",
  },
  {
    name: 'Mr. Sujith Reddy',
    role: 'Principal, Hyderabad',
    quote:
      'We integrated Ekluvya into our school curriculum. The LMS tools and video quality are exceptional. Student engagement doubled.',
  },
  {
    name: 'Mr. Rama Krishna',
    role: 'Teacher, Bangalore',
    quote:
      'Ekluvya has transformed the way we teach. The interactive content and analytics have made a significant impact on student learning outcomes.',
  },
];

export const DIRECTORS = [
  {
    role: "CHAIRMAN'S MESSAGE",
    name: 'Sri A Varada Reddy',
    image: '/images/chairman.png',
    message:
      "Ekluvya was built on the belief that great learning should be within everyone's reach. Through technology and innovation, we're shaping a smarter way to learn.",
  },
  {
    role: "DIRECTOR'S MESSAGE",
    name: 'Sri A Santhosh Reddy',
    image: '/images/director.png',
    message:
      'Every child has the potential to be a champion. Ekluvya gives them the tools to discover and maximize their true learning potential - beyond textbooks & limits.',
  },
];

/** Old Pricing.tsx static plans around the live /api/subscriptions plans. */
export const STATIC_PLANS = {
  basic: {
    id: 'basic',
    name: 'Basic (Free Trial)',
    ctaLabel: 'Sign Up Free',
    link: '/login',
    description: 'Explore Ekluvya with free access to the first video of every course.',
    features: [
      'Access Limited Courses',
      'Studio-Grade Video lessons',
      'Learn on Any Device',
      'Free Self Assessment',
    ],
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise Plan',
    ctaLabel: 'Request a Demo',
    link: '/enterprise-contact',
    description: 'Deliver impactful learning at scale with group discounts for schools & colleges.',
    features: [
      'Heavy Discounted Price',
      'School-Wide Access',
      'Teacher/Parent Analytics',
      'Dedicated Support',
    ],
  },
};
export const DEFAULT_PLAN_FEATURES = [
  'All Grades & Subjects',
  'Choose Your Teacher',
  'IIT & NEET Prep',
  'All Devices Access',
];

/** Track artwork the old site ships in /images, by course title. */
const TRACK_ART = new Set([
  'A Calm Mind',
  'Baby Steps',
  'CBSE',
  'Captaincy',
  'Critical Thinking',
  'Draw Notes',
  'Happiness Factory',
  'ICSE',
  'IIT Entrance',
  'IIT Foundation',
  'IIT JEE Exam',
  'LMS BiPC',
  'LMS MPC',
  'Mega Memory',
  'NEET Entrance',
  'NEET Exam',
  'Neet Foundation',
  'Pre Primary',
  'Prevision',
  'Primary',
  'Quick Learning',
  'Rich n How',
  'Shy No More',
  'Winning Habits',
]);
export function trackArt(title: string): string | undefined {
  const t = title.trim().toLowerCase();
  for (const name of TRACK_ART)
    if (name.toLowerCase() === t) return `/images/${encodeURIComponent(name)}.png`;
  return undefined;
}

/** Old header menu (components/Header/Header.tsx NAV_ITEMS). */
export const MENU: {
  label: string;
  href?: string;
  children?: { label: string; href: string }[];
}[] = [
  { label: 'Home', href: '/' },
  { label: 'Courses', href: '/home/courses' },
  { label: 'Blog', href: '/blog' },
  {
    label: 'Promos',
    children: [
      { label: 'Promo Video', href: '/promo-video' },
      { label: 'Brochure', href: '/brochure' },
    ],
  },
  {
    label: 'User Guides',
    children: [
      { label: 'User Guide - Web', href: '/user-guide-web' },
      { label: 'User Guide - App', href: '/user-guide-app' },
    ],
  },
];

/** Old footer columns. */
export const FOOTER_QUICK = [
  { label: 'About us', href: '/about-us' },
  { label: 'Courses', href: '/home/courses' },
  { label: 'News & Blogs', href: '/blog' },
  { label: 'Terms of Service', href: '/terms-of-service' },
  { label: 'Partner with us', href: '/enterprise-contact' },
];
export const FOOTER_POLICIES = [
  { label: 'Privacy Policy', href: '/privacy-policy' },
  { label: 'Cookie Policy', href: '/cookie-policy' },
  { label: 'Refund & Cancellation Policy', href: '/refund-and-cancellation-policy' },
  { label: 'Delivery Policy', href: '/delivery-policy' },
  { label: 'Grievance Redressal Policy', href: '/grievance-redressal-policy' },
];
