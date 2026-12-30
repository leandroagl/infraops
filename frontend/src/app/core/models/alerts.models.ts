export interface UnifiSiteConfig {
  id: string;
  clientId: string;
  clientName: string;
  siteId: string;
  siteName: string;
  isEnabled: boolean;
  createdAt: string;
}

export interface AvailableUnifiSite {
  siteId: string;
  siteName: string;
}

export interface CreateUnifiSiteRequest {
  clientId: string;
  clientName: string;
  siteId: string;
  siteName: string;
  isEnabled?: boolean;
}

export interface CreateUnifiSitesBulkRequest {
  clientId: string;
  clientName: string;
  isEnabled?: boolean;
  sites: AvailableUnifiSite[];
}

export interface UpdateUnifiSiteRequest {
  isEnabled?: boolean;
}
