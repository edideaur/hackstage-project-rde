import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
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
    note?: string;
    status?: string;
  };
  membershipStatus: string | null;
};

const rightsLabel: Record<string, string> = {
  authors: 'Autori',
  producers: 'Producători',
  performers: 'Interpreți',
  mixed: 'Mixt',
};

function membershipLabel(status: string | null) {
  if (status === 'verified') return 'Apartenență verificată';
  if (status === 'pending') return 'În verificare';
  if (status === 'rejected') return 'Verificare respinsă';
  if (status === 'claimed') return 'Apartenență adăugată';
  return 'Neconectată';
}

export default function SocietiesPage() {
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
      eyebrow="Societăți de gestiune colectivă"
      title="Cine colectează drepturile tale și ce decide fiecare."
      description="Trei societăți, trei tipuri de drepturi. Aici găsești documentele oficiale, fără să le traducem noi în altă lege.">
      {isLoading ? (
        <Text color="secondary" role="status">Se încarcă societățile…</Text>
      ) : (
        <Grid columns={{minWidth: 220, max: 3, repeat: 'fit'}} gap={5} align="start" width="100%">
          {societies.map(society => {
            const maxMembers = society.proxyRules.maxMembersPerHolder;
            const links = [
              {label: 'Site oficial', href: society.links.website},
              {label: 'Statut', href: society.links.statute},
              {label: 'Politică de repartizare', href: society.links.policy},
              {label: 'Raport de transparență', href: society.links.transparency},
            ].filter((link): link is {label: string; href: string} => Boolean(link.href));

            return (
              <Card key={society.id} padding={6}>
                <VStack gap={3} hAlign="start">
                  <HStack gap={2} vAlign="center" hAlign="between" width="100%" wrap="wrap">
                    <Text size="lg" weight="semibold">{society.name}</Text>
                    <Badge label={rightsLabel[society.rightsType] ?? society.rightsType} variant="neutral" />
                  </HStack>
                  <Text color="secondary" type="label">{society.fullName}</Text>

                  {isSignedIn && (
                    <Badge
                      label={membershipLabel(society.membershipStatus)}
                      variant={society.membershipStatus === 'verified' ? 'success' : 'neutral'}
                    />
                  )}

                  <VStack gap={1} hAlign="start">
                    <Text type="label" color="secondary">Ce colectează</Text>
                    <Text as="p">{society.collects}</Text>
                  </VStack>
                  <VStack gap={1} hAlign="start">
                    <Text type="label" color="secondary">Pe cine reprezintă</Text>
                    <Text as="p">{society.represents}</Text>
                  </VStack>

                  <VStack gap={1} hAlign="start">
                    <Text type="label" color="secondary">Procuri</Text>
                    <Text as="p">
                      {maxMembers
                        ? `Un mandatar poate reprezenta cel mult ${maxMembers} membri.`
                        : 'Regulile de procură se confirmă din statut.'}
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
              <Text weight="semibold">Vrei să vezi starea apartenenței tale?</Text>
              <Text color="secondary">Intră în cont și adaugă societățile din care faci parte.</Text>
            </VStack>
            <Button label="Intră în cont" href={memberPaths.join} />
          </HStack>
        </Card>
      )}

      <Card padding={6} variant="muted">
        <VStack gap={2} hAlign="start">
          <Text type="label" color="accent">De ce contează</Text>
          <Text as="p">
            Fiecare societate are propriul statut, propriile reguli de vot și propriul calendar.
            Înainte să mergi la o adunare, verifică ce documente trebuie să ai la tine și cum poți fi reprezentat.
          </Text>
        </VStack>
      </Card>
    </MemberPage>
  );
}
