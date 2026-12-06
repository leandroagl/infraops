import { DeviationOperator } from '../../deviation-rules/deviation-operator.enum';

export type DeviationSignalValueType = 'number' | 'boolean';

export interface DeviationSignalPhrase {
  before: string;
  after: string;
}

export interface DeviationSignal<TPayload> {
  key: string;
  label: string;
  valueType: DeviationSignalValueType;
  /** Solo señales numéricas: operador fijo con el que se compara el umbral. */
  operator?: DeviationOperator;
  /** Solo señales numéricas: texto antes y después del umbral en el catálogo. */
  phrase?: DeviationSignalPhrase;
  /** Solo señales numéricas: umbral cuando todavía no hay config guardada. */
  defaultThreshold?: number;
  compute: (payload: TPayload) => number | boolean | null;
}
