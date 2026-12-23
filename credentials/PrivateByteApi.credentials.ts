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
			description: 'Your PrivateByte Data API key (pbs_...) or general API key (pb_...). Create one at https://my.privatebyte.com/data (includes $0.10 free starter credit).',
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
