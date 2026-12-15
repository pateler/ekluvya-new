import type { Language } from './constants.js';

export const DICTIONARY: Record<Language, Record<string, string>> = {
  en: {
    'nav.classes': 'Classes',
    'nav.exams': 'Exams',
    'nav.courses': 'Courses',
    'nav.pricing': 'Pricing',
    'nav.forParents': 'For Parents',
    'nav.forSchools': 'For Schools',
    'nav.blog': 'Blog',
    'nav.login': 'Login',
    'nav.startTrial': 'Log in',
    'hero.eyebrow': 'Nursery to Class 12 • IIT-JEE & NEET • CBSE, ICSE & State Boards',
    'hero.title': 'Video learning from India’s top teachers, built for every board and pace.',
    'hero.subtitle':
      'Watch crystal-clear lessons in English & Hindi, test concepts with quick checks, and keep parents updated every week.',
    'hero.ctaPrimary': 'Explore courses',
    'hero.ctaSecondary': 'Watch Free Sample Lesson',
    'selector.title': 'Personalise for your class & board',
    'selector.classLabel': 'Class',
    'selector.boardLabel': 'Board / Exam',
    'sticky.label': 'Explore courses',
    'footer.newsletterTitle': 'Weekly Study Tips & Board Updates',
    'footer.newsletterPlaceholder': 'Enter parent or student email',
    'footer.newsletterCta': 'Subscribe',
  },
  hi: {
    'nav.classes': 'कक्षाएं',
    'nav.exams': 'परीक्षाएं',
    'nav.courses': 'कोर्स',
    'nav.pricing': 'प्लान और शुल्क',
    'nav.forParents': 'अभिभावकों के लिए',
    'nav.forSchools': 'स्कूलों के लिए',
    'nav.blog': 'ब्लॉग',
    'nav.login': 'लॉगिन',
    'nav.startTrial': 'लॉग इन',
    'hero.eyebrow': 'नर्सरी से कक्षा 12 • IIT-JEE और NEET • CBSE, ICSE व राज्य बोर्ड',
    'hero.title': 'भारत के श्रेष्ठ शिक्षकों से वीडियो लर्निंग, हर बोर्ड और गति के लिए।',
    'hero.subtitle':
      'अंग्रेज़ी और हिंदी में स्पष्ट वीडियो पाठ देखें, क्विक चेक से अभ्यास करें, और साप्ताहिक प्रगति रिपोर्ट पाएं।',
    'hero.ctaPrimary': 'कोर्स देखें',
    'hero.ctaSecondary': 'मुफ्त डेमो पाठ देखें',
    'selector.title': 'अपनी कक्षा और बोर्ड चुनें',
    'selector.classLabel': 'कक्षा',
    'selector.boardLabel': 'बोर्ड / परीक्षा',
    'sticky.label': 'कोर्स देखें',
    'footer.newsletterTitle': 'साप्ताहिक स्टडी टिप्स और बोर्ड अपडेट',
    'footer.newsletterPlaceholder': 'ईमेल पता दर्ज करें',
    'footer.newsletterCta': 'जुड़ें',
  },
};

export function t(lang: Language, key: string): string {
  return DICTIONARY[lang]?.[key] ?? DICTIONARY.en[key] ?? key;
}
