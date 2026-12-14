/**
 * The title and description of each index page. The page's own `load` and the
 * Open Graph image generator in `packages/scripts` both read them from here, so
 * a page and its social preview cannot drift apart.
 */
type IndexPage = {
  title: string;
  description: string;
};

export const writingIndex: IndexPage = {
  title: 'Writing',
  description: "A collection of articles, essays, and other writing that I've done over the years.",
};

/** The title of a paginated writing index page; page one is `writingIndex.title`. */
export const getWritingPageTitle = (page: number): string => `${writingIndex.title} — Page ${page}`;

export const coursesIndex: IndexPage = {
  title: 'Courses',
  description:
    "A collection of courses that I've taught over the years, including full course walkthroughs and recordings from Frontend Masters.",
};

export const projectsIndex: IndexPage = {
  title: 'Projects',
  description:
    'A collection of tools, experiments, and open source projects that I maintain or keep nearby.',
};

export const experimentsIndex: IndexPage = {
  title: 'Experiments',
  description:
    "Small interactive tools I've built to answer specific questions, mostly about what AI models cost and how coding agents spend their context.",
};

export const privacyIndex: IndexPage = {
  title: 'Privacy Policy',
  description:
    'What this website and the applications I operate collect, how that information is used, and how to have it deleted.',
};

export const termsIndex: IndexPage = {
  title: 'Terms of Service',
  description: 'The terms for using this website and the applications I operate.',
};
