// Bundled sample course catalog, attribution lookup, and URL param resolution.
import rawCourses from '../sample-course/courses.json';
import type { DocLang } from './lib/text';
import type { DocRec } from './lib/types';

export interface SampleSource {
  title: string;
  url: string;
  file: string;
}

export interface SampleCourse {
  id: string;
  lang: DocLang;
  srcDir: string;
  dir: string;
  name: Record<string, string>;
  subject: string;
  level: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  sources: SampleSource[];
}

export const SAMPLE_COURSES = rawCourses as SampleCourse[];
export const DEFAULT_SAMPLE_COURSE_ID = 'dsa-en'

/** Retired sample course ids (old links, stored settings) and the English course that replaced them. */
export const LEGACY_COURSE_IDS: Record<string, string> = {
  'dsa-vi': 'dsa-en',
  'quimica-es': 'chemistry-en',
};
export const MIT_LICENSE_URL = 'https://opensource.org/license/mit';

export function getSampleCourse(id?: string | null): SampleCourse | undefined {
  if (!id) return undefined;
  return SAMPLE_COURSES.find((c) => c.id === (LEGACY_COURSE_IDS[id] ?? id));
}

/** Resolve course display name in the current UI language, falling back to English. */
export function courseDisplayName(course: SampleCourse, uiLang: string): string {
  return course.name[uiLang] ?? course.name.en ?? Object.values(course.name)[0] ?? course.id;
}

/** Resolve `?sample=1` (the default English course) or `?sample=<id>` to a sample course. */
export function resolveSampleParam(param: string | null): SampleCourse | undefined {
  if (!param) return undefined;
  if (param === '1') return getSampleCourse(DEFAULT_SAMPLE_COURSE_ID);
  return getSampleCourse(param);
}

export function isSampleDoc(doc: DocRec): boolean {
  return Boolean(doc.sampleCourseId) || doc.id.startsWith('sample-');
}

export interface DocAttribution {
  course: SampleCourse;
  source?: SampleSource;
  isOriginal: boolean;
  license: string;
  licenseUrl: string;
}

/** Return attribution metadata for a bundled sample document, or null for user uploads. */
export function docAttribution(doc: DocRec): DocAttribution | null {
  let course = getSampleCourse(doc.sampleCourseId);
  if (!course && doc.id.startsWith('sample-')) {
    const rest = doc.id.slice('sample-'.length);
    course = SAMPLE_COURSES.find((c) => rest.startsWith(c.id + '-')) ?? getSampleCourse(DEFAULT_SAMPLE_COURSE_ID);
  }
  if (!course) return null;
  const source = course.sources.find((s) => s.file === doc.name);
  if (source) {
    return {
      course,
      source,
      isOriginal: false,
      license: course.license,
      licenseUrl: course.licenseUrl,
    };
  }
  // dsa-en lectures and all sample exams were written by the LectureLens team (MIT)
  return {
    course,
    isOriginal: true,
    license: 'MIT',
    licenseUrl: MIT_LICENSE_URL,
  };
}
