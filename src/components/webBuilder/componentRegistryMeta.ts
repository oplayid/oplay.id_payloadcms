import type { MessageKey } from '@/i18n/messages'

export type ComponentDefinitionMeta = {
  type: string
  /** Kunci katalog pesan, bukan teks tampilan. */
  category: MessageKey
  variants: string[]
}

/**
 * Metadata blok terpusat (tanpa referensi komponen React).
 *
 * Dipakai oleh konfigurasi Payload (`collections/blocks`) untuk membangun daftar
 * blocks, dan oleh registry komponen untuk memastikan tipe/varian sinkron, tanpa
 * menarik implementasi komponen (dan dependensi server/client-nya) ke bundle
 * admin yang tidak membutuhkannya.
 */
export const COMPONENT_REGISTRY_META: ComponentDefinitionMeta[] = [
  // --- KELOMPOK KOMPONEN UTAMA & LAMA ---
  {
    type: 'Navbar',
    category: 'webbuilder.blockCategories.navigation',
    variants: [
      'navbar-standard',
      'navbar-cyber-terminal',
      'navbar-floating-island',
      'navbar-command-palette',
      'navbar-dual-tier',
      'navbar-dynamic-island',
      'navbar-editorial',
    ],
  },
  {
    type: 'HeroBanner',
    category: 'webbuilder.blockCategories.headerHero',
    variants: [
      'hero-standard',
      'hero-cyber-terminal',
      'hero-split-bento',
      'hero-holographic-glow',
      'hero-status-ticker',
      'hero-minimal-bottom-left',
      'hero-casual-elegant',
      'hero-saas-showcase',
    ],
  },
  {
    type: 'LegalStats',
    category: 'webbuilder.blockCategories.analyticsNumbers',
    variants: ['default'],
  },
  {
    type: 'LegalImpactStats',
    category: 'webbuilder.blockCategories.analyticsNumbers',
    variants: ['default'],
  },
  {
    type: 'BranchNetwork',
    category: 'webbuilder.blockCategories.company',
    variants: ['default'],
  },
  {
    type: 'CatalogGrid',
    category: 'webbuilder.blockCategories.ecommerce',
    variants: ['default'],
  },
  {
    type: 'AIChatWidget',
    category: 'webbuilder.blockCategories.aiInteractive',
    variants: ['default'],
  },
  {
    type: 'Footer',
    category: 'webbuilder.blockCategories.navigation',
    variants: [
      'footer-standard',
      'footer-terminal',
      'footer-massive-grid',
      'footer-minimal-center',
      'footer-status-bar',
    ],
  },
  {
    type: 'ContentSection',
    category: 'webbuilder.blockCategories.content',
    variants: ['default'],
  },
  {
    type: 'BentoGrid',
    category: 'webbuilder.blockCategories.layoutGrid',
    variants: ['default'],
  },
  {
    type: 'EnterpriseCallout',
    category: 'webbuilder.blockCategories.marketingConversion',
    variants: ['default'],
  },
  {
    type: 'FeatureSteps',
    category: 'webbuilder.blockCategories.workflowSteps',
    variants: ['default'],
  },
  {
    type: 'FAQHub',
    category: 'webbuilder.blockCategories.faqGlossary',
    variants: ['default', 'list', 'bento'],
  },
  {
    type: 'TrustCompliance',
    category: 'webbuilder.blockCategories.securityTrust',
    variants: ['default'],
  },
  {
    type: 'PricingTiers',
    category: 'webbuilder.blockCategories.comparisonPricing',
    variants: ['default'],
  },
  {
    type: 'CompanyHub',
    category: 'webbuilder.blockCategories.company',
    variants: ['default'],
  },
  {
    type: 'ProfileHub',
    category: 'webbuilder.blockCategories.company',
    variants: ['default'],
  },
  {
    type: 'MediaCardGrid',
    category: 'webbuilder.blockCategories.mediaVisuals',
    variants: ['default'],
  },

  // --- KELOMPOK 15 KOMPONEN PRESET BARU ---
  {
    type: 'MetricsTicker',
    category: 'webbuilder.blockCategories.analyticsNumbers',
    variants: ['ticker-minimal', 'ticker-card', 'ticker-glow', 'ticker-vertical', 'ticker-compact'],
  },
  {
    type: 'FeatureMatrix',
    category: 'webbuilder.blockCategories.comparisonPricing',
    variants: [
      'matrix-standard',
      'matrix-highlight-middle',
      'matrix-side-cards',
      'matrix-terminal-style',
      'matrix-minimal-clean',
    ],
  },
  {
    type: 'TestimonialCarousel',
    category: 'webbuilder.blockCategories.socialProof',
    variants: [
      'testimonial-grid',
      'testimonial-featured-single',
      'testimonial-masonry',
      'testimonial-quote-bubble',
      'testimonial-minimal-slider',
      'testimonial-cards',
    ],
  },
  {
    type: 'ProcessRoadmap',
    category: 'webbuilder.blockCategories.workflowSteps',
    variants: [
      'roadmap-horizontal-cards',
      'roadmap-vertical-timeline',
      'roadmap-numbered-steps',
      'roadmap-interactive-steps',
      'roadmap-compact-pills',
    ],
  },
  {
    type: 'LogoCloud',
    category: 'webbuilder.blockCategories.brandingPartners',
    variants: [
      'logo-grid-monochrome',
      'logo-bordered-boxes',
      'logo-glow-cards',
      'logo-minimal-pills',
      'logo-row-clean',
    ],
  },
  {
    type: 'InteractiveTabs',
    category: 'webbuilder.blockCategories.navigationContent',
    variants: [
      'tabs-pill-top',
      'tabs-sidebar-layout',
      'tabs-grid-cards',
      'tabs-terminal-console',
      'tabs-minimal-underline',
    ],
  },
  {
    type: 'IntegrationGrid',
    category: 'webbuilder.blockCategories.ecosystemApps',
    variants: [
      'integration-grid-standard',
      'integration-horizontal-list',
      'integration-minimal-pills',
      'integration-glow-cards',
      'integration-category-grouped',
    ],
  },
  {
    type: 'ResourceLibrary',
    category: 'webbuilder.blockCategories.documentsFiles',
    variants: [
      'resource-card-grid',
      'resource-table-list',
      'resource-featured-download',
      'resource-category-tabs',
      'resource-minimal-card',
    ],
  },
  {
    type: 'TeamDirectory',
    category: 'webbuilder.blockCategories.peopleOrganization',
    variants: [
      'team-portrait-grid',
      'team-horizontal-card',
      'team-minimal-avatar',
      'team-interactive-overlay',
      'team-executive-spotlight',
    ],
  },
  {
    type: 'NewsletterCta',
    category: 'webbuilder.blockCategories.marketingConversion',
    variants: [
      'newsletter-centered-box',
      'newsletter-split-banner',
      'newsletter-floating-bar',
      'newsletter-minimal-card',
      'newsletter-terminal-glow',
    ],
  },
  {
    type: 'NotificationBanner',
    category: 'webbuilder.blockCategories.alertsAnnouncements',
    variants: [
      'banner-top-alert',
      'banner-floating-pill',
      'banner-with-icon',
      'banner-action-right',
      'banner-minimal-line',
    ],
  },
  {
    type: 'ComparisonSplit',
    category: 'webbuilder.blockCategories.comparisonAnalysis',
    variants: [
      'comparison-two-columns',
      'comparison-vs-badge',
      'comparison-table-format',
      'comparison-cards-stacked',
      'comparison-highlight-after',
    ],
  },
  {
    type: 'LiveStatus',
    category: 'webbuilder.blockCategories.systemMonitoring',
    variants: [
      'status-list-standard',
      'status-card-grid',
      'status-compact-badge',
      'status-minimal-line',
      'status-terminal-panel',
    ],
  },
  {
    type: 'GalleryLightbox',
    category: 'webbuilder.blockCategories.mediaVisuals',
    variants: [
      'gallery-grid-standard',
      'gallery-masonry-style',
      'gallery-featured-hero',
      'gallery-horizontal-strip',
      'gallery-minimal-cards',
    ],
  },
  {
    type: 'AccordionDirectory',
    category: 'webbuilder.blockCategories.faqGlossary',
    variants: [
      'accordion-vertical-list',
      'accordion-boxed-cards',
      'accordion-category-grouped',
      'accordion-minimal-lines',
      'accordion-expanded-first',
    ],
  },

  // --- KELOMPOK BIO KOMPONEN PRESET BARU ---
  {
    type: 'BioProfile',
    category: 'webbuilder.blockCategories.personalBranding',
    variants: ['bio-card-minimal', 'cv-modern-resume'],
  },
  {
    type: 'DocumentFlip',
    category: 'webbuilder.blockCategories.contentPortfolio',
    variants: ['dossier-folder'],
  },
  {
    type: 'ProfessionalCV',
    category: 'webbuilder.blockCategories.legalPortfolio',
    variants: ['default'],
  },
  {
    type: 'AnimatedPhotoBanner',
    category: 'webbuilder.blockCategories.visualGallery',
    variants: ['apple-coverflow', 'apple-stack', 'apple-smooth-scroll'],
  },
  {
    type: 'TeamMembersBanner',
    category: 'webbuilder.blockCategories.peopleOrganization',
    variants: ['apple-coverflow', 'apple-stack', 'apple-smooth-scroll'],
  },
  {
    type: 'AppleInteractiveShowcase',
    category: 'webbuilder.blockCategories.visualGallery',
    variants: ['hardware-video', 'bento-spotlight', 'sticky-stack', 'text-reveal'],
  },
  {
    type: 'AppleVideoScrub',
    category: 'webbuilder.blockCategories.visualGallery',
    variants: ['default'],
  },

  // --- KONTEN / ARTIKEL ---
  {
    type: 'ArticleList',
    category: 'webbuilder.blockCategories.content',
    variants: ['article-grid', 'article-list', 'article-featured', 'article-compact'],
  },
  {
    type: 'MemberList',
    category: 'webbuilder.blockCategories.peopleOrganization',
    variants: ['member-grid', 'member-list', 'member-compact'],
  },

  // --- UNDANGAN ---
  {
    type: 'InvitationCover',
    category: 'webbuilder.blockCategories.invitation',
    variants: ['cover-photo', 'cover-classic', 'cover-minimal'],
  },
  {
    type: 'EventHero',
    category: 'webbuilder.blockCategories.invitation',
    variants: ['hero-arch', 'hero-photo', 'hero-minimal'],
  },
  {
    type: 'EventDetails',
    category: 'webbuilder.blockCategories.invitation',
    variants: ['details-cards', 'details-list', 'details-minimal'],
  },
  {
    type: 'Countdown',
    category: 'webbuilder.blockCategories.invitation',
    variants: ['countdown-cards', 'countdown-inline'],
  },
  {
    type: 'EventCountdown',
    category: 'webbuilder.blockCategories.general',
    variants: ['countdown-cards', 'countdown-inline', 'countdown-minimal'],
  },
  {
    type: 'LocationMap',
    category: 'webbuilder.blockCategories.general',
    variants: ['map-card', 'map-coordinate', 'map-minimal'],
  },
  {
    type: 'InvitationGallery',
    category: 'webbuilder.blockCategories.invitation',
    variants: ['gallery-grid', 'gallery-masonry', 'gallery-carousel'],
  },
  {
    type: 'RsvpForm',
    category: 'webbuilder.blockCategories.invitation',
    variants: ['rsvp-card', 'rsvp-plain'],
  },
  {
    type: 'GiftInfo',
    category: 'webbuilder.blockCategories.invitation',
    variants: ['gift-cards', 'gift-list'],
  },

  // --- KEBEBASAN PENUH (KHUSUS SUPERADMIN) ---
  {
    type: 'AdvancedHTML',
    category: 'webbuilder.blockCategories.advanced',
    variants: ['default'],
  },
]
