import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {useCopy} from '../../i18n/provider';
import type {MessageKey} from '../../i18n/messages/ro';
import {MembershipStatus} from '../membership-proof';
import {memberPaths} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage} from '../ui';

type Society = {
  id: string;
  name: string;
  fullName: string;
  rightsType: string;
  collects: string;
  represents: string;
  links: {
    website: string | null;
    statute: string | null;
    policy: string | null;
    transparency: string | null;
  };
  proxyRules: {
    maxMembersPerHolder?: number | null;
    hasMemberCap?: boolean;
    note?: string;
    status?: string;
  };
  membershipStatus: string | null;
};

const rightsKeys: Record<string, MessageKey> = {
  authors: 'societies.rightsAuthors',
  producers: 'societies.rightsProducers',
  performers: 'societies.rightsPerformers',
  mixed: 'societies.rightsMixed',
};

export default function SocietiesPage() {
  const copy = useCopy();
  const {isSignedIn} = useMemberSession();
  const [societies, setSocieties] = useState<Society[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/societies', {credentials: 'same-origin'})
      .then(response => response.json())
      .then((data: {societies?: Society[]}) => {
        if (active) setSocieties(data.societies ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <MemberPage
      eyebrow={copy.t('societies.eyebrow')}
      title={copy.t('societies.title')}
      description={copy.t('societies.description')}
      actions={<Button label={copy.t('app.titleHome')} href={memberPaths.civicHome} />}>
      {isLoading ? (
        <Text color="secondary" role="status">{copy.t('societies.loading')}</Text>
      ) : (
        <Grid columns={{minWidth: 220, max: 3, repeat: 'fit'}} gap={5} align="start" width="100%">
          {societies.map(society => {
            const maxMembers = society.proxyRules.maxMembersPerHolder;
            const hasNoMemberCap = society.proxyRules.hasMemberCap === false;
            const links = [
              {label: copy.t('societies.website'), href: society.links.website},
              {label: copy.t('societies.statute'), href: society.links.statute},
              {label: copy.t('societies.policy'), href: society.links.policy},
              {label: copy.t('societies.transparency'), href: society.links.transparency},
            ].filter((link): link is {label: string; href: string} => Boolean(link.href));

            return (
              <Card key={society.id} padding={6}>
                <VStack gap={3} hAlign="start">
                  <HStack gap={2} vAlign="center" hAlign="between" width="100%" wrap="wrap">
                    <Text size="lg" weight="semibold">{society.name}</Text>
                    <Badge
                      label={rightsKeys[society.rightsType] ? copy.t(rightsKeys[society.rightsType]) : society.rightsType}
                      variant="neutral"
                    />
                  </HStack>
                  <Text color="secondary" type="label">{society.fullName}</Text>

                  {isSignedIn && <MembershipStatus societyId={society.id} societyName={society.name} />}

                  <VStack gap={1} hAlign="start">
                    <Text type="label" color="secondary">{copy.t('societies.collects')}</Text>
                    <Text as="p">{society.collects}</Text>
                  </VStack>
                  <VStack gap={1} hAlign="start">
                    <Text type="label" color="secondary">{copy.t('societies.represents')}</Text>
                    <Text as="p">{society.represents}</Text>
                  </VStack>

                  <VStack gap={1} hAlign="start">
                    <Text type="label" color="secondary">{copy.t('societies.proxies')}</Text>
                    <Text as="p">
                      {maxMembers
                        ? copy.t('societies.maxMembers', {count: maxMembers})
                        : hasNoMemberCap
                          ? copy.t('societies.noMemberCap')
                          : copy.t('societies.proxyRules')}
                    </Text>
                    {society.proxyRules.note && (
                      <Text type="label" color="secondary">{society.proxyRules.note}</Text>
                    )}
                  </VStack>

                  <HStack gap={2} wrap="wrap">
                    {links.map(link => (
                      <Button
                        key={`${society.id}-${link.label}`}
                        label={link.label}
                        size="sm"
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      />
                    ))}
                  </HStack>
                </VStack>
              </Card>
            );
          })}
        </Grid>
      )}

      {!isSignedIn && (
        <Card padding={6} variant="muted">
          <HStack gap={4} wrap="wrap" hAlign="between" vAlign="center">
            <VStack gap={1} hAlign="start">
              <Text weight="semibold">{copy.t('societies.membershipQuestion')}</Text>
              <Text color="secondary">{copy.t('societies.membershipBody')}</Text>
            </VStack>
            <Button label={copy.t('common.signIn')} href={memberPaths.join} />
          </HStack>
        </Card>
      )}

      <Card padding={6} variant="muted">
        <VStack gap={2} hAlign="start">
          <Text type="label" color="accent">{copy.t('societies.why')}</Text>
          <Text as="p">{copy.t('societies.whyBody')}</Text>
        </VStack>
      </Card>
    </MemberPage>
  );
}
