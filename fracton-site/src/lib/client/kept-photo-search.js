// A photo search that was left for a pill's page, so going back shows the same results. Only in memory.
let kept = null;
if (typeof document !== 'undefined') document.addEventListener('astro:page-load', () => { if (!/\/samples\//u.test(location.pathname)) kept = null; });

export const keepPhotoSearch = (resume) => { kept = resume; };
/** For the Samples page: continues the search with `resume(host)`, or null when it was opened some other way. */
export const takeKeptPhotoSearch = () => {
	const resume = history.state?.photoSearch ? kept : null;
	kept = null;
	return resume;
};
