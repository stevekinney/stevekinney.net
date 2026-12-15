export type CourseContentsRelatedLink = {
  title: string;
  href: string;
};

export type CourseContentsItem = {
  title: string;
  href: string;
  related?: CourseContentsRelatedLink[];
};

export type CourseContentsSection = {
  title?: string;
  item: CourseContentsItem[];
};

export type CourseContentsData = {
  section: CourseContentsSection[];
  metadata?: {
    unlisted?: string[];
  };
};

export type ContentType = 'writing' | 'course' | 'lesson' | 'project';

export type WritingIndexEntry = {
  title: string;
  description: string;
  date: string;
  modified?: string;
  slug: string;
  sourcePath: string;
  sourceHash: string;
  path: string;
};

export type CourseIndexEntry = {
  title: string;
  description: string;
  date: string;
  modified?: string;
  slug: string;
  sourcePath: string;
  sourceHash: string;
  path: string;
  contents?: CourseContentsData;
};

export type LessonIndexEntry = {
  title: string;
  description: string;
  modified?: string;
  slug: string;
  courseSlug: string;
  courseTitle: string;
  sourcePath: string;
  sourceHash: string;
  path: string;
};

export type ProjectIndexEntry = {
  name: string;
  description: string;
  githubUrl: string;
  npmPackages?: string[];
  productionUrl?: string;
  writingPath?: string;
  youtubeUrl?: string;
  /** The last commit that changed the project's name, description or body. */
  modified?: string;
  slug: string;
  sourcePath: string;
  sourceHash: string;
  path: string;
};

export type SiteContentIndex = {
  posts: WritingIndexEntry[];
  courses: CourseIndexEntry[];
  projects: ProjectIndexEntry[];
};

export type ContentRouteBase = {
  path: string;
  title: string;
  description: string;
  modified?: string;
  sourcePath: string;
  sourceHash: string;
  llmsPath: string;
  openGraphPath: string;
  contentType: ContentType;
};

export type WritingContentRoute = ContentRouteBase & {
  contentType: 'writing';
  slug: string;
  date: string;
};

export type CourseContentRoute = ContentRouteBase & {
  contentType: 'course';
  date: string;
  courseSlug: string;
  contents?: CourseContentsData;
};

export type LessonContentRoute = ContentRouteBase & {
  contentType: 'lesson';
  courseSlug: string;
  courseTitle: string;
  lessonSlug: string;
};

export type ProjectContentRoute = Omit<ContentRouteBase, 'modified'> & {
  contentType: 'project';
  projectSlug: string;
  name: string;
  githubUrl: string;
  npmPackages?: string[];
  productionUrl?: string;
  writingPath?: string;
  youtubeUrl?: string;
  date?: string;
  modified?: string;
};

export type ContentRoute =
  WritingContentRoute | CourseContentRoute | LessonContentRoute | ProjectContentRoute;

export type GeneratedContentPrerenderEntries = {
  writing: Array<{ slug: string }>;
  courses: Array<{ course: string }>;
  lessons: Array<{ course: string; lesson: string }>;
  projects: Array<{ project: string }>;
};

export type GeneratedContentMeta = {
  hash: string;
  sourceFileCount: number;
  routeCount: number;
  playgroundCount: number;
};

export type GeneratedContent = {
  meta: GeneratedContentMeta;
  siteIndex: SiteContentIndex;
  routes: Record<string, ContentRoute>;
  writing: WritingIndexEntry[];
  courses: CourseIndexEntry[];
  lessons: LessonIndexEntry[];
  projects: ProjectIndexEntry[];
  prerenderEntries: GeneratedContentPrerenderEntries;
  /**
   * The date of the last commit that touched each page whose source is a route folder, by route
   * path: `/privacy`, `/terms` and each `/experiments/<slug>`. Absent from older generated files.
   */
  pageDates?: Record<string, string>;
};
