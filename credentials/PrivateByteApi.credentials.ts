import type { IAuthenticateGeneric, ICredentialTestRequest, ICredentialType, Icon, INodeProperties } from 'n8n-workflow';

export class PrivateByteApi implements ICredentialType {
	name = 'privateByteApi';
	displayName = 'PrivateByte Data API';
	icon: Icon = 'file:privatebyte.svg';
	documentationUrl = 'https://privatebyte.com/data';
	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'Your PrivateByte Data API key (pbs_...), general API key (pb_...), or 24h instant trial key (pbt_... from POST https://my.privatebyte.com/api/v1/data/trial-key — 20 free calls, no signup). Create a permanent key at https://my.privatebyte.com/data ($0.10 free starter credit).',
		},
	];
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};
	test: ICredentialTestRequest = {
		request: { baseURL: 'https://my.privatebyte.com', url: '/api/v1/data/usage-summary', method: 'GET' },
	};
}
