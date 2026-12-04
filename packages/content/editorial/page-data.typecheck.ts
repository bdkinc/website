import type { PageData } from '../src/editorial.ts';

type Assert<T extends true> = T;
type AreOptional<T, K extends keyof T> = { [P in K]-?: {} extends Pick<T, P> ? true : false }[K];

type AboutLinks = Assert<AreOptional<PageData<'about'>, 'relatedPages' | 'relatedPagesHeading'>>;
type IbmSections = Assert<AreOptional<PageData<'service-ibm-power'>, 'storage' | 'watsonx' | 'ibmiManaged'>>;
type CloudPosts = Assert<AreOptional<PageData<'service-cloud-hosting'>, 'relatedPosts' | 'relatedPostsHeading'>>;
type Ai = PageData<'service-artificial-intelligence'>;
type AiPlatforms = Assert<AreOptional<Ai['watsonx'], 'platforms'>>;
type CloudPost = NonNullable<PageData<'service-cloud-hosting'>['relatedPosts']>[number];
type CloudPostDescription = Assert<AreOptional<CloudPost, 'description'>>;

function checkPageAccess(page: Ai, post: CloudPost): void {
  // @ts-expect-error A published page can predate the governance section.
  void page.governance.pillars;
  void page.governance?.pillars;
  const description: string | undefined = post.description;
  void description;
}
