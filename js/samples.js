/**
 * Sample Portraits & Local Visual Reference Archive
 * All images are locally generated editorial assets bundled in ./assets/.
 * They are used to demonstrate real client-side perceptual matching without
 * fabricating live web-scraping results or exposing personal data.
 */

export const SAMPLE_QUERIES = [
  {
    id: 'query-london',
    label: 'Trench Portrait',
    subtitle: 'London daylight sample',
    src: './assets/query-portrait.jpg',
  },
  {
    id: 'query-brick',
    label: 'Brick Portrait',
    subtitle: 'Glasses & overcast light',
    src: './assets/sample-brick.jpg',
  },
  {
    id: 'query-coastal',
    label: 'Coastal Cliff',
    subtitle: 'Non-face visual lookup',
    src: './assets/sample-coastal.jpg',
  },
];

export const BUILTIN_ARCHIVE = [
  {
    id: 'arch-cafe',
    title: 'Golden Hour Cafe Portrait',
    sourceDomain: 'editorial-archive.local',
    category: 'Social',
    captured: 'Demo Archive · 50mm',
    note: 'Outdoor three-quarter portrait in warm afternoon light wearing a light coat and scarf.',
    src: './assets/sample-cafe.jpg',
    url: '#compare-arch-cafe',
    isSample: true,
  },
  {
    id: 'arch-gallery',
    title: 'Modern Gallery Window Portrait',
    sourceDomain: 'journal-samples.local',
    category: 'News & Blogs',
    captured: 'Demo Archive · Natural Light',
    note: 'Indoor portrait next to tall gallery windows in olive tailoring with neutral walls.',
    src: './assets/sample-gallery.jpg',
    url: '#compare-arch-gallery',
    isSample: true,
  },
  {
    id: 'arch-trench',
    title: 'London Street Trench Study',
    sourceDomain: 'street-lookbook.local',
    category: 'Image Platforms',
    captured: 'Demo Archive · 85mm',
    note: 'Centered street portrait in soft overcast daylight against stone townhouses.',
    src: './assets/query-portrait.jpg',
    url: '#compare-arch-trench',
    isSample: true,
  },
  {
    id: 'arch-studio',
    title: 'Plaster Backdrop Studio Headshot',
    sourceDomain: 'studio-index.local',
    category: 'Web',
    captured: 'Demo Archive · Soft Key',
    note: 'Minimalist neutral studio headshot with charcoal knitwear and soft directional lighting.',
    src: './assets/sample-studio.jpg',
    url: '#compare-arch-studio',
    isSample: true,
  },
  {
    id: 'arch-brick',
    title: 'Urban Brick Wall Portrait',
    sourceDomain: 'portrait-notes.local',
    category: 'Social',
    captured: 'Demo Archive · 85mm',
    note: 'Overcast outdoor portrait against weathered brick with navy wool outerwear.',
    src: './assets/sample-brick.jpg',
    url: '#compare-arch-brick',
    isSample: true,
  },
  {
    id: 'arch-coastal',
    title: 'Misty Coastal Cliff at Dawn',
    sourceDomain: 'field-studies.local',
    category: 'Image Platforms',
    captured: 'Demo Archive · Film Scan',
    note: 'Quiet coastal landscape with muted slate sea, mist, and warm sandstone cliff faces.',
    src: './assets/sample-coastal.jpg',
    url: '#compare-arch-coastal',
    isSample: true,
  },
];

export const WEB_SEARCH_ENGINES = [
  {
    id: 'google-lens',
    name: 'Google Lens',
    description: 'Visual web & exact image match',
    uploadUrl: 'https://lens.google.com/',
    byUrlTemplate: (url) => `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(url)}`,
  },
  {
    id: 'bing-visual',
    name: 'Bing Visual Search',
    description: 'Similar images & web sources',
    uploadUrl: 'https://www.bing.com/visualsearch',
    byUrlTemplate: (url) => `https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:${encodeURIComponent(url)}`,
  },
  {
    id: 'yandex',
    name: 'Yandex Images',
    description: 'Strong portrait & lookalike lookup',
    uploadUrl: 'https://yandex.com/images/',
    byUrlTemplate: (url) => `https://yandex.com/images/search?rpt=imageview&url=${encodeURIComponent(url)}`,
  },
  {
    id: 'tineye',
    name: 'TinEye',
    description: 'Exact duplicate & oldest appearance',
    uploadUrl: 'https://tineye.com/',
    byUrlTemplate: (url) => `https://tineye.com/search?url=${encodeURIComponent(url)}`,
  },
];
