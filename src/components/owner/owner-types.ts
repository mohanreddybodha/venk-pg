export interface OwnerSettings {
  pgName: string;
  isInitialized: boolean;
  hasBanner?: boolean;
  bannerUrl?: string | null;
  inviteToken: string;
  termsAndConditions: string;
  termsVersion: number;
  acPricePerBed: number;
  nonAcPricePerBed: number;
  overdueGraceDays: number;
  updatedAt: string;
}

export interface OwnerBootstrap {
  owner: { email: string };
  settings: OwnerSettings;
  counts: {
    requested: number;
    active: number;
    checkedOut: number;
  };
}
