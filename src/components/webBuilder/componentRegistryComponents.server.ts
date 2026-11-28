import React from 'react'

// Impor Komponen Lama
import HeroBannerBlock from './blocks/HeroBannerBlock'
import LegalStatsBlock from './blocks/LegalStatsBlock'
import AIChatBlock from './blocks/AIChatBlock'
import NavbarBlock from './blocks/NavbarBlock'
import FooterBlock from './blocks/FooterBlock'
import ContentSectionBlock from './blocks/ContentSectionBlock'
import BentoGridBlock from './blocks/BentoGridBlock'
import EnterpriseCalloutBlock from './blocks/EnterpriseCalloutBlock'
import FeatureStepsBlock from './blocks/FeaturesStepsBlock'
import FAQHubBlock from './blocks/FAQHubBlock'
import TrustComplianceBlock from './blocks/TrustComplianceBlock'
import PricingTiersBlock from './blocks/PricingTiersBlock'
import CompanyHubBlock from './blocks/CompanyHubBlock'
import ProfileHubBlock from './blocks/ProfilHubBlock'
import MediaCardBlock from './blocks/MediaCardBlock'

// Impor 15 Komponen Preset Baru dari folder /preset
import MetricsTickerBlock from './preset/MetricsTickerBlock'
import FeatureMatrixBlock from './preset/FeatureMatrixBlock'
import TestimonialCarouselBlock from './preset/TestimonialCarouselBlock'
import ProcessRoadmapBlock from './preset/ProcessRoadmapBlock'
import LogoCloudBlock from './preset/LogoCloudBlock'
import InteractiveTabsBlock from './preset/InteractiveTabsBlock'
import IntegrationGridBlock from './preset/IntegrationGridBlock'
import ResourceLibraryBlock from './preset/ResourceLibraryBlock'
import TeamDirectoryBlock from './preset/TeamDirectoryBlock'
import NewsletterCtaBlock from './preset/NewsletterCtaBlock'
import NotificationBannerBlock from './preset/NotificationBannerBlock'
import ComparisonSplitBlock from './preset/ComparisonSplitBlock'
import LiveStatusBlock from './preset/LiveStatusBlock'
import GalleryLightboxBlock from './preset/GalleryLightboxBlock'
import AccordionDirectoryBlock from './preset/AccordionDirectoryBlock'

// Impor Komponen Preset Baru untuk Bio /Bio
import BioProfileBlock from '@/components/webBuilder/bio/BioProfileBlock'
import DocumentFlipBlock from '@/components/webBuilder/bio/DocumentFlipBlock'
import ProfessionalCVBlock from '@/components/webBuilder/bio/ProfessionalCVBlock'
import AnimatedPhotoBannerBlock from '@/components/webBuilder/bio/AnimatedPhotoBannerBlock'
import TeamMembersBannerBlock from '@/components/webBuilder/bio/TeamMembersBannerBlock'
import AppleInteractiveShowcaseBlock from '@/components/webBuilder/bio/AppleInteractiveShowcaseBlock'
import AppleVideoScrubBlock from '@/components/webBuilder/bio/AppleVideoScrubBlock'
import AdvancedHTMLBlock from './blocks/AdvancedHTMLBlock'
import ArticleListBlock from './blocks/ArticleListBlock'
import MemberListBlock from './blocks/MemberListBlock'
import LegalImpactStatsBlock from './blocks/LegalImpactStatsBlock'
import BranchNetworkBlock from './blocks/BranchNetworkBlock'
import CatalogGridBlock from './blocks/CatalogGridBlock'
import InvitationCoverBlock from './blocks/invitation/InvitationCoverBlock'
import EventHeroBlock from './blocks/invitation/EventHeroBlock'
import EventDetailsBlock from './blocks/invitation/EventDetailsBlock'
import CountdownBlock from './blocks/invitation/CountdownBlock'
import InvitationGalleryBlock from './blocks/invitation/InvitationGalleryBlock'
import RsvpFormBlock from './blocks/invitation/RsvpFormBlock'
import GiftInfoBlock from './blocks/invitation/GiftInfoBlock'
import EventCountdownBlock from './blocks/EventCountdownBlock'
import LocationMapBlock from './blocks/LocationMapBlock'

/* eslint-disable @typescript-eslint/no-explicit-any -- Props blok beragam dan berasal dari editor. */
export const SERVER_COMPONENTS: Record<string, React.ComponentType<any>> = {
  Navbar: NavbarBlock,
  HeroBanner: HeroBannerBlock,
  LegalStats: LegalStatsBlock,
  LegalImpactStats: LegalImpactStatsBlock,
  BranchNetwork: BranchNetworkBlock,
  CatalogGrid: CatalogGridBlock,
  AIChatWidget: AIChatBlock,
  Footer: FooterBlock,
  ContentSection: ContentSectionBlock,
  BentoGrid: BentoGridBlock,
  EnterpriseCallout: EnterpriseCalloutBlock,
  FeatureSteps: FeatureStepsBlock,
  FAQHub: FAQHubBlock,
  TrustCompliance: TrustComplianceBlock,
  PricingTiers: PricingTiersBlock,
  CompanyHub: CompanyHubBlock,
  ProfileHub: ProfileHubBlock,
  MediaCardGrid: MediaCardBlock,
  MetricsTicker: MetricsTickerBlock,
  FeatureMatrix: FeatureMatrixBlock,
  TestimonialCarousel: TestimonialCarouselBlock,
  ProcessRoadmap: ProcessRoadmapBlock,
  LogoCloud: LogoCloudBlock,
  InteractiveTabs: InteractiveTabsBlock,
  IntegrationGrid: IntegrationGridBlock,
  ResourceLibrary: ResourceLibraryBlock,
  TeamDirectory: TeamDirectoryBlock,
  NewsletterCta: NewsletterCtaBlock,
  NotificationBanner: NotificationBannerBlock,
  ComparisonSplit: ComparisonSplitBlock,
  LiveStatus: LiveStatusBlock,
  GalleryLightbox: GalleryLightboxBlock,
  AccordionDirectory: AccordionDirectoryBlock,
  BioProfile: BioProfileBlock,
  DocumentFlip: DocumentFlipBlock,
  ProfessionalCV: ProfessionalCVBlock,
  AnimatedPhotoBanner: AnimatedPhotoBannerBlock,
  TeamMembersBanner: TeamMembersBannerBlock,
  AppleInteractiveShowcase: AppleInteractiveShowcaseBlock,
  AppleVideoScrub: AppleVideoScrubBlock,
  ArticleList: ArticleListBlock,
  MemberList: MemberListBlock,
  InvitationCover: InvitationCoverBlock,
  EventHero: EventHeroBlock,
  EventDetails: EventDetailsBlock,
  Countdown: CountdownBlock,
  EventCountdown: EventCountdownBlock,
  LocationMap: LocationMapBlock,
  InvitationGallery: InvitationGalleryBlock,
  RsvpForm: RsvpFormBlock,
  GiftInfo: GiftInfoBlock,
  AdvancedHTML: AdvancedHTMLBlock,
}
