import { describe, expect, it } from 'vitest';

import { load } from './+layout.server';

const loadCourseLayout = async (course: string): Promise<unknown> =>
  load({ params: { course } } as Parameters<typeof load>[0]);

describe('course layout', () => {
  it('loads a course by its slug', async () => {
    await expect(loadCourseLayout('testing')).resolves.toMatchObject({
      course: { slug: 'testing' },
    });
  });

  // `/courses/<course>.md` is the course's Markdown twin, a separate route. The layout no longer
  // redirects it, so the page route must never accept it as a slug.
  it('answers 404 for a `.md` slug instead of redirecting', async () => {
    await expect(loadCourseLayout('testing.md')).rejects.toMatchObject({ status: 404 });
  });
});
