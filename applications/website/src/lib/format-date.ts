const formatDate = (
  date: Date | string,
  { locale = 'en-US', short = false }: { locale?: string; short?: boolean } = {},
): string => {
  const isCalendarDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
  if (typeof date === 'string') date = new Date(date);
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: short ? 'short' : 'long',
    day: 'numeric',
    ...(isCalendarDate ? { timeZone: 'UTC' } : {}),
  };

  return date.toLocaleDateString(locale, options);
};

export const toISODate = (date: Date | string): string => {
  if (typeof date === 'string') date = new Date(date);
  return date.toISOString();
};

export default formatDate;
