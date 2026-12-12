import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Table, proportional} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {useCopy} from '../../i18n/provider';
import type {MessageKey} from '../../i18n/messages/ro';
import {memberPaths} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage} from '../ui';

const storageKeys: Array<{data: MessageKey; purpose: MessageKey; retention: MessageKey}> = [
  {data: 'privacy.row1Data', purpose: 'privacy.row1Purpose', retention: 'privacy.row1Retention'},
  {data: 'privacy.row2Data', purpose: 'privacy.row2Purpose', retention: 'privacy.row2Retention'},
  {data: 'privacy.row3Data', purpose: 'privacy.row3Purpose', retention: 'privacy.row3Retention'},
  {data: 'privacy.row4Data', purpose: 'privacy.row4Purpose', retention: 'privacy.row4Retention'},
  {data: 'privacy.row5Data', purpose: 'privacy.row5Purpose', retention: 'privacy.row5Retention'},
  {data: 'privacy.row6Data', purpose: 'privacy.row6Purpose', retention: 'privacy.row6Retention'},
  {data: 'privacy.rowEmailData', purpose: 'privacy.rowEmailPurpose', retention: 'privacy.rowEmailRetention'},
  {data: 'privacy.rowProofData', purpose: 'privacy.rowProofPurpose', retention: 'privacy.rowProofRetention'},
  {data: 'privacy.rowViewsData', purpose: 'privacy.rowViewsPurpose', retention: 'privacy.rowViewsRetention'},
  {data: 'privacy.rowPushData', purpose: 'privacy.rowPushPurpose', retention: 'privacy.rowPushRetention'},
  {data: 'privacy.row7Data', purpose: 'privacy.row7Purpose', retention: 'privacy.row7Retention'},
  {data: 'privacy.row8Data', purpose: 'privacy.row8Purpose', retention: 'privacy.row8Retention'},
  {data: 'privacy.row9Data', purpose: 'privacy.row9Purpose', retention: 'privacy.row9Retention'},
];

export default function PrivacyPage() {
  const copy = useCopy();
  const {member, isSignedIn} = useMemberSession();
  const storageRows = storageKeys.map(row => ({
    data: copy.t(row.data),
    purpose: copy.t(row.purpose),
    retention: copy.t(row.retention),
  }));

  return (
    <MemberPage
      eyebrow={copy.t('privacy.eyebrow')}
      title={copy.t('privacy.title')}
      description={copy.t('privacy.description')}
      backHref={memberPaths.home}
      backLabel={copy.t('privacy.backHome')}>
      <Banner status="warning" title={copy.t('privacy.bannerTitle')} description={copy.t('privacy.bannerBody')} />

      <Card padding={6}>
        <VStack gap={4} hAlign="start">
          <Text size="lg" weight="semibold">{copy.t('privacy.short')}</Text>
          <Text as="p" color="secondary">{copy.t('privacy.shortBody')}</Text>
          <HStack gap={2} wrap="wrap">
            <Button label={copy.t('privacy.englishNotice')} href={memberPaths.privacyEn} />
            <Button label={copy.t('privacy.cookiePolicy')} href={memberPaths.cookiePolicy} />
          </HStack>
        </VStack>
      </Card>

      <VStack gap={3} width="100%">
        <Text size="lg" weight="semibold">{copy.t('privacy.storageTitle')}</Text>
        <Table
          data={storageRows}
          columns={[
            {key: 'data', header: copy.t('privacy.colData'), width: proportional(1)},
            {key: 'purpose', header: copy.t('privacy.colPurpose'), width: proportional(1)},
            {key: 'retention', header: copy.t('privacy.colRetention'), width: proportional(1)},
          ]}
          density="compact"
          dividers="rows"
        />
      </VStack>

      <Card padding={6}>
        <VStack gap={5} hAlign="start">
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('privacy.legalTitle')}</Text>
            <Text as="p" color="secondary">{copy.t('privacy.legalBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('privacy.whereTitle')}</Text>
            <Text as="p" color="secondary">{copy.t('privacy.whereBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('privacy.cookieTitle')}</Text>
            <Text as="p" color="secondary">{copy.t('privacy.cookieBody')}</Text>
            <Button label={copy.t('privacy.readCookiePolicy')} size="sm" href={memberPaths.cookiePolicy} />
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('privacy.neverTitle')}</Text>
            <Text as="p" color="secondary">{copy.t('privacy.neverBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('privacy.phoneTitle')}</Text>
            <Text as="p" color="secondary">{copy.t('privacy.phoneBody')}</Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('privacy.rightsTitle')}</Text>
            <Text as="p" color="secondary">{copy.t('privacy.rightsBody')}</Text>
          </VStack>

          <VStack gap={2} hAlign="start">
            <Text weight="semibold">{copy.t('privacy.consentTitle')}</Text>
            {isSignedIn ? (
              <Text as="p" color="secondary">
                {copy.t('privacy.consentMember', {
                  date: copy.date(member?.consentAt ?? null, 'join.consentDateUnrecorded'),
                  version: member?.consentVersion
                    ? copy.t('privacy.consentVersion', {version: member.consentVersion})
                    : '',
                })}
              </Text>
            ) : (
              <Text as="p" color="secondary">{copy.t('privacy.consentGuest')}</Text>
            )}
            <HStack gap={2} wrap="wrap">
              {isSignedIn ? (
                <>
                  <Button label={copy.t('join.download')} href="/api/member/export" />
                  <Button label={copy.t('privacy.openAccount')} href={memberPaths.join} />
                </>
              ) : (
                <>
                  <Button label={copy.t('common.signIn')} variant="primary" href={memberPaths.join} />
                  <Button label={copy.t('privacy.viewSocieties')} href={memberPaths.societies} />
                </>
              )}
              <Button label={copy.t('privacy.englishNotice')} href={memberPaths.privacyEn} />
              <Button label={copy.t('privacy.cookiePolicy')} href={memberPaths.cookiePolicy} />
            </HStack>
          </VStack>
        </VStack>
      </Card>

      <Text color="secondary" type="label">{copy.t('privacy.footer')}</Text>
    </MemberPage>
  );
}
