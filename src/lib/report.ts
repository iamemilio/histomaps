import { REPO, type Origin } from './change.ts';

/** The suggestions made by whoever is signed in to GitHub, open and finished. */
export const mySuggestionsLink = `https://github.com/${REPO}/issues?q=${encodeURIComponent('is:issue author:@me label:suggestion')}`;

/** GitHub's new-issue page for anything that is not an edit to the map. */
export function reportLink(about: string, from: Origin) {
  const fields = new URLSearchParams({ template: 'report.yml', from, ...(about && { where: about }) });
  return `https://github.com/${REPO}/issues/new?${fields}`;
}
