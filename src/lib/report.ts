import { REPO } from './change';

/** The suggestions made by whoever is signed in to GitHub, open and finished. */
export const mySuggestionsLink = `https://github.com/${REPO}/issues?q=${encodeURIComponent('is:issue author:@me label:suggestion')}`;

/** GitHub's new-issue page for anything that is not an edit to the map. */
export function reportLink(about = '') {
  const fields = new URLSearchParams({ template: 'report.yml', ...(about && { where: about }) });
  return `https://github.com/${REPO}/issues/new?${fields}`;
}
