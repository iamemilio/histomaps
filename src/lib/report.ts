import { REPO } from './change';

/** GitHub's new-issue page for anything that is not an edit to the map. */
export function reportLink(about = '') {
  const fields = new URLSearchParams({ template: 'report.yml', ...(about && { where: about }) });
  return `https://github.com/${REPO}/issues/new?${fields}`;
}
