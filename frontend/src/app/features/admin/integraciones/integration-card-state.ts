export type ConnectionStatus = 'ok' | 'error' | 'unknown';

export interface CardState {
  loading: boolean; saving: boolean; testing: boolean;
  connectionStatus: ConnectionStatus; connectionMessage: string;
  updatedAt: Date | null; updatedBy: string | null;
}

export const initCard = (): CardState => ({
  loading: true, saving: false, testing: false,
  connectionStatus: 'unknown', connectionMessage: '',
  updatedAt: null, updatedBy: null,
});
