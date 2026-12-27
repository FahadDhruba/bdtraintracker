// Parts of the original app that have no Bangladesh content yet. Each one stays
// hidden until its switch is on. See docs/features.md for what each needs.
export const features: Record<
  'rides' | 'mystery' | 'delayHistory' | 'photos' | 'stories' | 'reports' | 'equipment',
  boolean
> = {
  // 3D rides need train and landmark models, terrain and scenery.
  rides: false,
  // The daily puzzle needs licensed station photographs.
  mystery: false,
  // Delay comparisons need several weeks of recorded arrivals.
  delayHistory: false,
  photos: false,
  stories: false,
  // Train and station reports need a provider in src/core/reports.ts.
  reports: false,
  // Coach and locomotive details need a Bangladesh Railway source.
  equipment: false,
}
