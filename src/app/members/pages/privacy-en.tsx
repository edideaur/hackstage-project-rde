import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Table, proportional} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {memberPaths} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage} from '../ui';

type StorageRow = {
  data: string;
  purpose: string;
  retention: string;
};

const storageRows: StorageRow[] = [
  {
    data: 'Chosen name, language, consent time and notice version',
    purpose: 'Identify you in your own account and prove which notice you accepted.',
    retention: 'Until you delete the account.',
  },
  {
    data: 'Optional email address, email consent and preferences',
    purpose: 'Send only the notification categories you tick.',
    retention: 'Until you withdraw consent, clear the address or delete the account. Queue rows go after 90 days.',
  },
  {
    data: 'Societies, optional member number, status and verification date',
    purpose: 'Show the assemblies and documents relevant to you.',
    retention: 'Until you remove the society or delete the account.',
  },
  {
    data: 'Membership proof file (PDF, JPEG or PNG)',
    purpose: 'Verify a membership you chose to prove. The file is private, never public.',
    retention: 'Deleted 30 days after the decision; only the decision and its date remain.',
  },
  {
    data: 'Vote intentions per agenda item',
    purpose: 'Show you your own choice and count choices anonymously.',
    retention: 'Until the assembly date + 30 days, or until you withdraw the intention / delete the account.',
  },
  {
    data: 'Proposal backings and the “show my name” flag',
    purpose: 'Count support. A name appears only if you choose it.',
    retention: 'Until you withdraw the backing or delete the account.',
  },
  {
    data: 'Prepared proxy record: holder name and instructions',
    purpose: 'Let you prepare text you print, sign and send yourself. We do not sign or send it.',
    retention: 'Until the assembly date + 30 days, or until you delete the account.',
  },
  {
    data: 'Local session (HttpOnly cookie)',
    purpose: 'Keep you signed in on this device without a password.',
    retention: '30 days, or until sign-out / account deletion.',
  },
  {
    data: 'Push subscription, preferences and quiet hours',
    purpose: 'Deliver notifications you enable and respect the hours you choose.',
    retention: 'Until you disable push. A device not seen for 180 days is removed.',
  },
  {
    data: 'Which agenda items you opened',
    purpose: 'Show what is new. One row per item, no re-open history.',
    retention: '12 months.',
  },
  {
    data: 'Count of questions asked about documents',
    purpose: 'Limit abuse. The question text is not stored.',
    retention: '90 days.',
  },
  {
    data: 'Technical deletion, export or admin audit entry',
    purpose: 'Prove the operation happened. It holds a pseudonymous id, counts and a salted IP hash, not your name or content.',
    retention: 'Actor email and IP hash are anonymised after 24 months; the action record remains.',
  },
  {
    data: 'Technical error reports',
    purpose: 'Fix bugs. Browser reports start only after consent; server reports carry no name, cookies, headers or request bodies.',
    retention: 'Up to 90 days.',
  },
];

function formatConsentDate(value: string | null) {
  if (!value) return 'not recorded';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

export default function PrivacyEnPage() {
  const {member, isSignedIn} = useMemberSession();

  return (
    <MemberPage
      eyebrow="Your data"
      title="What we know, how long we keep it, and what we never do."
      description="English version of the Quorum prototype privacy notice. Same facts as the Romanian notice."
      backHref={memberPaths.privacy}
      backLabel="Romanian notice">
      <Banner
        status="warning"
        title="Prototype · demonstrative data"
        description="Quorum is a hackathon prototype. Assembly and document data are demonstrative until the official convener confirms them. We do not hold votes and do not receive signed proxies. This notice has not been reviewed by a lawyer yet."
      />

      <Card padding={6}>
        <VStack gap={4} hAlign="start">
          <Text size="lg" weight="semibold">In short</Text>
          <Text as="p" color="secondary">
            To use Quorum you need a local account: a name, the societies you belong to and your
            consent to store your vote intentions and backings. We do not ask for a phone number,
            SMS code, password or payment details. We do not send your data to societies, labels or
            employers.
          </Text>
          <HStack gap={2} wrap="wrap">
            <Button label="Cookie policy" href={memberPaths.cookiePolicy} />
            <Button label="Romanian notice" href={memberPaths.privacy} />
          </HStack>
        </VStack>
      </Card>

      <VStack gap={3} width="100%">
        <Text size="lg" weight="semibold">What we store, why and for how long</Text>
        <Table
          data={storageRows}
          columns={[
            {key: 'data', header: 'What we store', width: proportional(1)},
            {key: 'purpose', header: 'Why', width: proportional(1)},
            {key: 'retention', header: 'How long', width: proportional(1)},
          ]}
          density="compact"
          dividers="rows"
        />
      </VStack>

      <Card padding={6}>
        <VStack gap={5} hAlign="start">
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Legal basis</Text>
            <Text as="p" color="secondary">
              Storing intentions, backings and prepared proxy records is based on your consent, given
              by an unchecked box at sign-up. Vote intentions and proxy instructions can reveal a
              political opinion, so we treat them as a special category and rely on your explicit
              consent. The account and session are necessary to provide the service. Security and
              abuse prevention are our legitimate interest in keeping the platform working. You can
              withdraw consent at any time by deleting the intention, backing or record, or your
              account.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Where the data lives</Text>
            <Text as="p" color="secondary">
              The prototype runs on the team’s infrastructure. For beta we target an EU region; the
              provider and exact region must be confirmed before beta and this notice will be updated.
              Email (Resend) and error reporting are possible subprocessors, with regions and data
              processing agreements still being confirmed; we will not use them with real data until
              they are signed. Server logs do not contain your name, cookies, headers or request
              bodies. Browser error reporting starts only if you accept it and goes to a separate
              service, also without your name, cookies or request content. We use no analytics,
              tracking pixels or ads.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Cookies</Text>
            <Text as="p" color="secondary">
              Only essential cookies: your member session and, in the admin area only, the
              administrator session. There are no analytics, advertising or tracking cookies.
              Browser error reporting stays off until you accept it.
            </Text>
            <Button label="Read the cookie policy" size="sm" href={memberPaths.cookiePolicy} />
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">What we never do</Text>
            <Text as="p" color="secondary">
              We do not vote for you. We do not receive, sign or store proxies. We do not sell data.
              We do not send your vote intentions to societies, labels or employers. We do not use
              analytics, tracking pixels or ads. We do not ask for your phone number in the prototype.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Phone and verification</Text>
            <Text as="p" color="secondary">
              The prototype does not collect a phone number and sends no SMS or OTP codes. Phone
              verification and membership confirmation are deferred to beta. If we add them, we will
              ask for separate consent before collecting anything.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Your rights</Text>
            <Text as="p" color="secondary">
              You can download everything we hold about you as a JSON file, correct your name,
              language and societies in the account, and delete the account without writing to us.
              Deletion removes your name, memberships, proofs, intentions, backings, prepared proxy
              records, sessions and notification settings. You can withdraw consent, request
              restriction or object to processing based on legitimate interest. Only anonymous
              numbers remain, with no link to you. For any other request: privacy@quorum.example
              (demonstration address, to be replaced before beta). You can complain to the Romanian
              data-protection authority (ANSPDCP, www.dataprotection.ro) or to your local authority.
            </Text>
          </VStack>

          <VStack gap={2} hAlign="start">
            <Text weight="semibold">Your consent</Text>
            {isSignedIn ? (
              <Text as="p" color="secondary">
                You gave consent on {formatConsentDate(member?.consentAt ?? null)}
                {member?.consentVersion ? `, version ${member.consentVersion}` : ''}.
                You can download your data or delete the account from the account area.
              </Text>
            ) : (
              <Text as="p" color="secondary">
                You do not have an account yet. At sign-up you will see an unchecked box for storing
                intentions and backings; without it the account is not created.
              </Text>
            )}
            <HStack gap={2} wrap="wrap">
              {isSignedIn ? (
                <>
                  <Button label="Download my data" href="/api/member/export" />
                  <Button label="Open account" href={memberPaths.join} />
                </>
              ) : (
                <>
                  <Button label="Sign in" variant="primary" href={memberPaths.join} />
                  <Button label="See societies" href={memberPaths.societies} />
                </>
              )}
            </HStack>
          </VStack>
        </VStack>
      </Card>

      <Text color="secondary" type="label">
        Version privacy-2026-12-12. This notice is written for the prototype and will be reviewed
        by a lawyer before beta; DPAs and the hosting region are not confirmed yet. It makes no
        promises about votes: Quorum only helps you understand the agenda and prepare your
        participation.
      </Text>
    </MemberPage>
  );
}
