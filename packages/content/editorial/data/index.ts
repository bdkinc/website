import home from './home.json' with { type: 'json' };
import about from './about.json' with { type: 'json' };
import services from './services.json' with { type: 'json' };
import blog from './blog.json' with { type: 'json' };
import contact from './contact.json' with { type: 'json' };
import referral from './referral.json' with { type: 'json' };
import thanksForVisitingBdk from './thanks-for-visiting-bdk.json' with { type: 'json' };
import privacy from './privacy.json' with { type: 'json' };
import terms from './terms.json' with { type: 'json' };
import notFound from './not-found.json' with { type: 'json' };
import maryland from './location-maryland-eastern-shore.json' with { type: 'json' };
import delaware from './location-delaware-eastern-shore.json' with { type: 'json' };
import serviceLocation from './service-location.json' with { type: 'json' };
import industryLocation from './industry-location.json' with { type: 'json' };
import applicationDevelopment from './service-application-development.json' with { type: 'json' };
import artificialIntelligence from './service-artificial-intelligence.json' with { type: 'json' };
import businessAnalytics from './service-business-analytics.json' with { type: 'json' };
import cloudHosting from './service-cloud-hosting.json' with { type: 'json' };
import cybersecurity from './service-cybersecurity.json' with { type: 'json' };
import ediSolutions from './service-edi-solutions.json' with { type: 'json' };
import hostedErp from './service-hosted-erp.json' with { type: 'json' };
import ibmPower from './service-ibm-power.json' with { type: 'json' };
import serviceIbmPowerSystems from './service-ibm-power-systems.json' with { type: 'json' };
import serviceIbmStorage from './service-ibm-storage.json' with { type: 'json' };
import serviceIbmWatsonx from './service-ibm-watsonx.json' with { type: 'json' };
import serviceIbmIManagedServices from './service-ibm-i-managed-services.json' with { type: 'json' };
import ibmPowerSolutions from './ibm-power-solutions.json' with { type: 'json' };
import managedIt from './service-managed-it.json' with { type: 'json' };
import unlimitedHelpDesk from './service-unlimited-help-desk.json' with { type: 'json' };
import disasterRecoveryPlanning from './service-disaster-recovery-planning.json' with { type: 'json' };
import communications from './service-communications.json' with { type: 'json' };
import settings from './settings.json' with { type: 'json' };
import campaignItConsultation from './campaign-it-consultation.json' with { type: 'json' };
import theBdkTeam from './concept-a-team.json' with { type: 'json' };
import bdkInTheCommunity from './concept-a-community.json' with { type: 'json' };
import publicPrivateHosting from './concept-a-hosting.json' with { type: 'json' };
import ibmSolutions from './concept-a-ibm-solutions.json' with { type: 'json' };
import ibmStorage from './concept-a-ibm-storage.json' with { type: 'json' };
import ibmWatsonx from './concept-a-watsonx.json' with { type: 'json' };
import wpautotermsPrivacy from './concept-a-legal-privacy.json' with { type: 'json' };
import wpautotermsTerms from './concept-a-legal-terms.json' with { type: 'json' };

export const pageDefinitions = {
  'campaign-it-consultation': campaignItConsultation,
  home,
  about,
  services,
  blog,
  contact,
  referral,
  'thanks-for-visiting-bdk': thanksForVisitingBdk,
  privacy,
  terms,
  'not-found': notFound,
  'location-maryland-eastern-shore': maryland,
  'location-delaware-eastern-shore': delaware,
  'service-location': serviceLocation,
  'industry-location': industryLocation,
  'service-application-development': applicationDevelopment,
  'service-artificial-intelligence': artificialIntelligence,
  'service-business-analytics': businessAnalytics,
  'service-cloud-hosting': cloudHosting,
  'service-cybersecurity': cybersecurity,
  'service-edi-solutions': ediSolutions,
  'service-hosted-erp': hostedErp,
  'service-ibm-power': ibmPower,
  'service-ibm-power-systems': serviceIbmPowerSystems,
  'service-ibm-storage': serviceIbmStorage,
  'service-ibm-watsonx': serviceIbmWatsonx,
  'service-ibm-i-managed-services': serviceIbmIManagedServices,
  'service-managed-it': managedIt,
  // Managed IT child pages at preserved root paths; not services-collection records.
  'unlimited-help-desk': unlimitedHelpDesk,
  'disaster-recovery-planning': disasterRecoveryPlanning,
  communications,
  // Legacy About pages at preserved paths.
  'the-bdk-team': theBdkTeam,
  'bdk-in-the-community': bdkInTheCommunity,
  // Retained catalogs still referenced by existing templates; public routes are aliases.
  'public-private-hosting': publicPrivateHosting,
  'ibm-power-solutions': ibmPowerSolutions,
  'ibm-solutions': ibmSolutions,
  'ibm-storage': ibmStorage,
  'ibm-watsonx': ibmWatsonx,
  // Footer-linked legacy legal documents at /wpautoterms/*; separate from the shared privacy/terms keys.
  'wpautoterms-privacy': wpautotermsPrivacy,
  'wpautoterms-terms': wpautotermsTerms,
} as const;
export const settingsDefinition = settings;
