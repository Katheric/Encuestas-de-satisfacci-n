import type { ClientConfig, ModuleConfig, SurveyResponse } from '../types';
import { normalizeClient, normalizeSurveyConfig } from '../surveyConfig';

const APPS_SCRIPT_URL = import.meta.env.VITE_APPS_SCRIPT_URL as string;

if (!APPS_SCRIPT_URL) {
  console.warn('Falta VITE_APPS_SCRIPT_URL en las variables de entorno');
}

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
  stack?: string;
};

type UploadLogoResult = {
  fileId: string;
  fileUrl: string;
  fileName: string;
};

type InitialData = {
  clients: ClientConfig[];
  responses: SurveyResponse[];
  surveyConfig: Record<string, ModuleConfig[]>;
};

async function getJson<T>(params: Record<string, string>) {
  const url = new URL(APPS_SCRIPT_URL);
  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });

  const res = await fetch(url.toString(), {
    method: 'GET',
  });

  const data: ApiResponse<T> = await res.json();

  if (!data.success) {
    throw new Error(data.message || 'Error en GET');
  }

  return data.data;
}

async function postJson<T>(action: string, payload?: unknown) {
  const res = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action,
      payload,
    }),
  });

  const data: ApiResponse<T> = await res.json();

  if (!data.success) {
    throw new Error(data.message || 'Error en POST');
  }

  return data.data;
}

export async function getInitialData(): Promise<InitialData> {
  const data = await getJson<InitialData>({ action: 'getInitialData' });
  return {
    ...data,
    clients: (data.clients || []).map(normalizeClient),
    surveyConfig: data.surveyConfig ? normalizeSurveyConfig(data.surveyConfig) : data.surveyConfig,
  };
}

export async function getClients(): Promise<ClientConfig[]> {
  return (await getJson<ClientConfig[]>({ action: 'getClients' })).map(normalizeClient);
}

export async function getResponses(): Promise<SurveyResponse[]> {
  return getJson<SurveyResponse[]>({ action: 'getResponses' });
}

export async function getSurveyConfig(): Promise<Record<string, ModuleConfig[]>> {
  return normalizeSurveyConfig(await getJson<Record<string, ModuleConfig[]>>({ action: 'getConfig' }));
}

export async function getClientBySlug(slug: string): Promise<ClientConfig | null> {
  const client = await getJson<ClientConfig | null>({
    action: 'getClientBySlug',
    slug,
  });
  return client ? normalizeClient(client) : null;
}

export async function createClient(payload: Partial<ClientConfig> & { logoFileId?: string }) {
  return normalizeClient(await postJson<ClientConfig>('createClient', normalizeClient(payload)));
}

export async function updateClient(payload: Partial<ClientConfig> & { id: string; logoFileId?: string }) {
  return normalizeClient(await postJson<ClientConfig>('updateClient', normalizeClient(payload)));
}

export async function deleteClient(clientId: string) {
  return postJson<{ deleted: boolean; clientId: string }>('deleteClient', { clientId });
}

export async function saveSurveyResponse(payload: {
  clientId: string;
  answers: { questionId: string; value: string | number }[];
}) {
  return postJson<SurveyResponse>('saveSurveyResponse', payload);
}

export async function saveSurveyConfig(config: Record<string, ModuleConfig[]>) {
  const cleanConfig = normalizeSurveyConfig(config);
  const savedConfig = await postJson<Record<string, ModuleConfig[]>>('saveConfig', { config: cleanConfig });
  if (!savedConfig || typeof savedConfig !== 'object' || Array.isArray(savedConfig)) {
    throw new Error('El servidor no devolvió una configuración válida.');
  }
  return normalizeSurveyConfig(savedConfig);
}

export async function uploadLogo(payload: {
  clientId?: string;
  fileName: string;
  mimeType: string;
  base64: string;
}): Promise<UploadLogoResult> {
  return postJson<UploadLogoResult>('uploadLogo', payload);
}
