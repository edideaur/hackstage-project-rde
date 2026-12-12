import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Table, proportional} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {useCopy} from '../../i18n/provider';
import {memberPaths} from '../navigation';
import {MemberPage} from '../ui';

export default function CookiesPage() {
  const copy = useCopy();
  const cookies = [
    {name: 'quorum_member', purpose: copy.t('cookies.memberPurpose'), duration: copy.t('cookies.memberDuration')},
    {name: 'quorum.session_token', purpose: copy.t('cookies.adminPurpose'), duration: copy.t('cookies.eightHours')},
    {name: 'quorum.session_data', purpose: copy.t('cookies.adminDataPurpose'), duration: copy.t('cookies.eightHours')},
  ];
  const storageRows = [
    {name: 'quorum_error_reporting_consent', purpose: copy.t('cookies.errorConsentPurpose')},
    {name: 'quorum:proposal:youtube-monitoring', purpose: copy.t('cookies.togglePurpose')},
  ];

  return (
    <MemberPage
      eyebrow={copy.t('cookies.eyebrow')}
      title={copy.t('cookies.title')}
      description={copy.t('cookies.description')}
      backHref={memberPaths.privacy}
      backLabel={copy.t('cookies.back')}>
      <Banner status="info" title={copy.t('cookies.bannerTitle')} description={copy.t('cookies.bannerBody')} />

      <VStack gap={3} width="100%">
        <Text size="lg" weight="semibold">{copy.t('cookies.essential')}</Text>
        <Table
          data={cookies}
          columns={[
            {key: 'name', header: copy.t('cookies.name'), width: proportional(1)},
            {key: 'purpose', header: copy.t('cookies.purpose'), width: proportional(1)},
            {key: 'duration', header: copy.t('cookies.duration'), width: proportional(1)},
          ]}
          density="compact"
          dividers="rows"
        />
      </VStack>

      <Card padding={6}>
        <VStack gap={4} hAlign="start">
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('cookies.local')}</Text>
            <Text as="p" color="secondary">{copy.t('cookies.localBody')}</Text>
            {storageRows.map(row => (
              <Text key={row.name} as="p" color="secondary">
                <Text weight="semibold">{row.name}</Text> — {row.purpose}
              </Text>
            ))}
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('cookies.notUsed')}</Text>
            <Text as="p" color="secondary">{copy.t('cookies.notUsedBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('cookies.errors')}</Text>
            <Text as="p" color="secondary">{copy.t('cookies.errorsBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('cookies.control')}</Text>
            <Text as="p" color="secondary">{copy.t('cookies.controlBody')}</Text>
          </VStack>
          <HStack gap={2} wrap="wrap">
            <Button label={copy.t('common.privacyNotice')} href={memberPaths.privacy} />
            <Button label={copy.t('cookies.privacyEn')} href={memberPaths.privacyEn} />
          </HStack>
        </VStack>
      </Card>
    </MemberPage>
  );
}
