import type { VideoItem } from "../components/VideoUploader";

export interface CaseData {
  applicantNo?: string;
  fg?: string;
  track?: string;
  reason?: string[];
  otherReason?: string;
  resultAffected?: string;
  retests?: string;
  vehicle?: string;
  colors: { c1: boolean; c2: boolean };
  colorVals: { c1?: string; c2?: string };
  comments?: string;
  videos?: VideoItem[];
}

export interface Case {
  id: number;
  collapsed: boolean;
  data: CaseData;
}