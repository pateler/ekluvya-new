/**
 * My Learning strings [English, हिन्दी]. Imported only by the lazy My Learning chunks (never the public entry).
 * Same rules as src/i18n: a key exists in both languages; `{name}` placeholders are filled from vars.
 */
import { useCallback } from 'react';
import { useAppStore } from '@/stores/useAppStore';

const ml = {
  // layout
  'ml.section': ['My Learning', 'मेरी पढ़ाई'],
  'ml.sectionNav': ['My Learning sections', 'मेरी पढ़ाई के भाग'],
  'ml.tab.progress': ['Progress', 'प्रगति'],
  'ml.tab.list': ['My List', 'मेरी सूची'],
  'ml.tab.planner': ['Study Planner', 'स्टडी प्लानर'],
  'ml.tab.badges': ['Badges', 'बैज'],
  'ml.tab.groups': ['Study Groups', 'स्टडी ग्रुप'],
  'ml.tab.live': ['Live Classes', 'लाइव क्लास'],
  'ml.tab.reports': ['Reports', 'रिपोर्ट'],
  'ml.retry': ['Try again', 'फिर से कोशिश करें'],
  'ml.loadError': ['We could not load this. Check your connection and try again.', 'यह लोड नहीं हो सका। अपना कनेक्शन जाँचें और फिर से कोशिश करें।'],
  'ml.saveError': ['That did not save. Please try again.', 'यह सेव नहीं हुआ। कृपया फिर से कोशिश करें।'],
  'ml.cancel': ['Cancel', 'रद्द करें'],
  'ml.save': ['Save', 'सेव करें'],
  'ml.delete': ['Delete', 'हटाएँ'],
  'ml.edit': ['Edit', 'बदलें'],
  'ml.undo': ['Undo', 'वापस लें'],
  'ml.sample': ['(SAMPLE)', '(नमूना)'],
  'ml.min': ['{n} min', '{n} मिनट'],
  'ml.hours': ['{n} h', '{n} घं'],
  'ml.seeAll': ['See all', 'सब देखें'],
  'ml.loadMore': ['Load more', 'और दिखाएँ'],
  'ml.showing': ['Showing {n} of {total}', '{total} में से {n} दिख रहे हैं'],

  // progress header
  'ml.p.title': ['Progress', 'प्रगति'],
  'ml.p.hello': ['Hi {name}', 'नमस्ते {name}'],
  'ml.p.profile': ['Profile', 'प्रोफ़ाइल'],
  'ml.p.switchProfile': ['Switch profile', 'प्रोफ़ाइल बदलें'],
  'ml.p.goalOf': ['{done} of {goal} videos today', 'आज {goal} में से {done} वीडियो'],
  'ml.p.goalNudge': ['A little every day adds up.', 'हर दिन थोड़ा-थोड़ा मिलकर बहुत हो जाता है।'],
  'ml.p.goalMet': ['Goal met for today. Well done!', 'आज का लक्ष्य पूरा। बहुत बढ़िया!'],
  'ml.p.todaysGoal': ["Today's goal", 'आज का लक्ष्य'],
  'ml.p.goalPick': ['Videos per day', 'हर दिन वीडियो'],
  'ml.p.goalHint': ['5 videos a day is the minimum we suggest to keep a streak going.', 'स्ट्रीक बनाए रखने के लिए हम दिन में कम से कम 5 वीडियो सुझाते हैं।'],
  'ml.p.goalSaved': ['Daily goal set to {n} videos', 'दैनिक लक्ष्य {n} वीडियो पर सेट'],
  'ml.p.goalOption': ['{n} videos a day', 'दिन में {n} वीडियो'],
  'ml.p.nextBest': ['Next best', 'अगला सबसे अच्छा'],
  'ml.p.continue': ['Continue', 'जारी रखें'],
  'ml.p.start': ['Start', 'शुरू करें'],
  'ml.p.reason.paused': ['You paused here', 'आपने यहाँ रोका था'],
  'ml.p.reason.plan': ['Next in your plan', 'आपके प्लान में अगला'],
  'ml.p.reason.weak': ['Weak topic: {topic}', 'कमज़ोर विषय: {topic}'],
  'ml.p.reason.next': ['Next in this chapter', 'इस अध्याय में अगला'],
  'ml.p.noNext': ['Pick a chapter in Courses and your next video will show here.', 'कोर्स में कोई अध्याय चुनें, आपका अगला वीडियो यहाँ दिखेगा।'],
  'ml.p.streak': ['Streak', 'स्ट्रीक'],
  'ml.p.bestStreak': ['Best streak', 'सर्वश्रेष्ठ स्ट्रीक'],
  'ml.p.watched': ['Watched', 'देखा गया'],
  'ml.p.notes': ['Notes', 'नोट्स'],
  'ml.p.days': ['{n} days', '{n} दिन'],
  'ml.p.day': ['1 day', '1 दिन'],
  'ml.p.minutes': ['{n} min', '{n} मिनट'],
  'ml.p.openNotes': ['Open your notes', 'अपने नोट्स खोलें'],
  'ml.p.continueWatching': ['Continue watching', 'देखना जारी रखें'],
  'ml.p.resumeAt': ['Resume at {time}', '{time} से जारी रखें'],
  'ml.p.noContinue': ['Videos you start will wait for you here.', 'जो वीडियो आप शुरू करेंगे, वे यहाँ आपका इंतज़ार करेंगे।'],
  'ml.p.chapters': ['Chapter completion', 'अध्याय पूरे'],
  'ml.p.badges': ['Badges', 'बैज'],
  'ml.p.filterSubject': ['Subject', 'विषय'],
  'ml.p.allSubjects': ['All subjects', 'सभी विषय'],
  'ml.p.filterState': ['Status', 'स्थिति'],
  'ml.p.state.all': ['All', 'सभी'],
  'ml.p.state.in_progress': ['In progress', 'जारी'],
  'ml.p.state.completed': ['Completed', 'पूरे'],
  'ml.p.state.not_started': ['Not started', 'शुरू नहीं'],
  'ml.p.sort': ['Sort', 'क्रम'],
  'ml.p.sort.recent': ['Recently watched', 'हाल में देखे'],
  'ml.p.sort.progress': ['Most complete', 'सबसे ज़्यादा पूरे'],
  'ml.p.sort.syllabus': ['Syllabus order', 'पाठ्यक्रम क्रम'],
  'ml.p.videosOf': ['{done} of {total} videos', '{total} में से {done} वीडियो'],
  'ml.p.noVideos': ['No videos yet', 'अभी कोई वीडियो नहीं'],
  'ml.p.chapterTotals': ['{completed} completed · {inProgress} in progress · {notStarted} not started', '{completed} पूरे · {inProgress} जारी · {notStarted} शुरू नहीं'],
  'ml.p.noChapters': ['No chapters match these filters.', 'इन फ़िल्टर से कोई अध्याय नहीं मिला।'],
  'ml.p.newTitle': ['Your learning starts here', 'आपकी पढ़ाई यहीं से शुरू होती है'],
  'ml.p.newBody': ['Watch your first video and your streak, chapters and next steps will appear here.', 'अपना पहला वीडियो देखें, आपकी स्ट्रीक, अध्याय और अगले कदम यहाँ दिखेंगे।'],
  'ml.p.browse': ['Browse courses', 'कोर्स देखें'],
  'ml.p.ringLabel': ['{n}% of the chapter complete', 'अध्याय {n}% पूरा'],
  'ml.p.goalRing': ['{done} of {goal} videos watched today', 'आज {goal} में से {done} वीडियो देखे'],

  // my list
  'ml.l.title': ['My List', 'मेरी सूची'],
  'ml.l.counts': ['{videos} videos · {notes} notes saved', '{videos} वीडियो · {notes} नोट्स सेव'],
  'ml.l.videos': ['Videos', 'वीडियो'],
  'ml.l.notes': ['Notes', 'नोट्स'],
  'ml.l.show': ['Show', 'दिखाएँ'],
  'ml.l.search': ['Search your notes', 'अपने नोट्स खोजें'],
  'ml.l.searchVideos': ['Search saved videos', 'सेव किए वीडियो खोजें'],
  'ml.l.allChapters': ['All chapters', 'सभी अध्याय'],
  'ml.l.chapter': ['Chapter', 'अध्याय'],
  'ml.l.sort.recent': ['Recently saved', 'हाल में सेव'],
  'ml.l.sort.subject': ['By subject', 'विषय के अनुसार'],
  'ml.l.remove': ['Remove from My List', 'मेरी सूची से हटाएँ'],
  'ml.l.removed': ['Removed from My List', 'मेरी सूची से हटाया गया'],
  'ml.l.restored': ['Back in My List', 'फिर से मेरी सूची में'],
  'ml.l.open': ['Open {title}', '{title} खोलें'],
  'ml.l.jumpTo': ['Play from {time}', '{time} से चलाएँ'],
  'ml.l.noteFrom': ['From {video}', '{video} से'],
  'ml.l.editNote': ['Edit note', 'नोट बदलें'],
  'ml.l.deleteNote': ['Delete this note?', 'यह नोट हटाएँ?'],
  'ml.l.deleteBody': ['This note will be removed for good.', 'यह नोट हमेशा के लिए हट जाएगा।'],
  'ml.l.noteDeleted': ['Note deleted', 'नोट हटाया गया'],
  'ml.l.noteSaved': ['Note saved', 'नोट सेव हुआ'],
  'ml.l.noteText': ['Note', 'नोट'],
  'ml.l.select': ['Select', 'चुनें'],
  'ml.l.selectItem': ['Select {title}', '{title} चुनें'],
  'ml.l.selected': ['{n} selected', '{n} चुने गए'],
  'ml.l.removeSelected': ['Remove selected', 'चुने हुए हटाएँ'],
  'ml.l.deleteSelected': ['Delete selected', 'चुने हुए हटाएँ'],
  'ml.l.clearSelection': ['Clear selection', 'चयन हटाएँ'],
  'ml.l.emptyVideos': ['No saved videos yet', 'अभी कोई सेव वीडियो नहीं'],
  'ml.l.emptyVideosBody': ['Tap the bookmark on any video to keep it here.', 'किसी भी वीडियो पर बुकमार्क दबाएँ, वह यहाँ रहेगा।'],
  'ml.l.emptyNotes': ['No notes yet', 'अभी कोई नोट नहीं'],
  'ml.l.emptyNotesBody': ['Add a note while you watch and it will be saved here with its time.', 'देखते समय नोट जोड़ें, वह समय के साथ यहाँ सेव होगा।'],
  'ml.l.noMatch': ['Nothing matches your search.', 'आपकी खोज से कुछ नहीं मिला।'],
  'ml.l.watchedPct': ['{n}% watched', '{n}% देखा'],
} as const satisfies Record<string, readonly [string, string]>;

export type MlKey = keyof typeof ml;
export type MlLang = 'en' | 'hi';
const extra: Record<string, readonly [string, string]> = {};

/** Later sections (planner, badges, …) register their own tables from their chunks. */
export function registerMl(table: Record<string, readonly [string, string]>) {
  Object.assign(extra, table);
}

export function mlTranslate(lang: MlLang, key: string, vars?: Record<string, string | number>): string {
  const pair = (ml as Record<string, readonly [string, string]>)[key] ?? extra[key];
  let text = pair ? pair[lang === 'hi' ? 1 : 0] : key;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}

const locale = (lang: MlLang) => (lang === 'hi' ? 'hi-IN' : 'en-IN');

/** Hook: t(), the language and localised number / date / duration formatters (IST). */
export function useMl() {
  const lang = useAppStore((s) => s.language) as MlLang;
  const t = useCallback((key: MlKey | (string & {}), vars?: Record<string, string | number>) => mlTranslate(lang, key, vars), [lang]);
  const num = useCallback((n: number, digits = 0) => new Intl.NumberFormat(locale(lang), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n), [lang]);
  /** "1.2 h" from 60+ minutes, else "37 min". */
  const dur = useCallback((minutes: number) => (minutes >= 60 ? t('ml.hours', { n: num(minutes / 60, 1) }) : t('ml.min', { n: num(Math.max(0, Math.round(minutes))) })), [num, t]);
  const date = useCallback(
    (value: string | Date, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => {
      const d = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00+05:30`) : new Date(value);
      return new Intl.DateTimeFormat(locale(lang), { timeZone: 'Asia/Kolkata', ...opts }).format(d);
    },
    [lang],
  );
  return { t, lang, num, dur, date };
}
