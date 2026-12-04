function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildSearchRegex(
  findText: string,
  options: { matchCase: boolean; useRegex: boolean }
): RegExp | null {
  if (!findText) return null;
  const pattern = options.useRegex ? findText : escapeRegExp(findText);
  const flags = options.matchCase ? 'g' : 'gi';
  return new RegExp(pattern, flags);
}
