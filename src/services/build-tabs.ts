import { BUILD_TABS, type Build, type BuildTab } from "@/domain/models";

/** The character cards of the `labs` tab only say something for a generated PoE1 challenge. */
const POE2_TABS = BUILD_TABS.filter((tab) => tab !== "labs");

/** Challenge builds are PoE1 builds and keep the upstream views; everything imported is PoE2. */
export function isPoe2Build(build: Pick<Build, "sourceType">) {
  return build.sourceType !== "random";
}

export function getBuildTabs(build?: Pick<Build, "sourceType">): readonly BuildTab[] {
  return build && !isPoe2Build(build) ? BUILD_TABS : POE2_TABS;
}

/** The stored tab can belong to another kind of build. */
export function resolveBuildTab(build: Pick<Build, "sourceType"> | undefined, tab: BuildTab): BuildTab {
  return getBuildTabs(build).includes(tab) ? tab : "overview";
}
