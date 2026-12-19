import { SignIn } from "@/components/SignIn";

type Props = { searchParams: Promise<{ callbackUrl?: string | string[]; error?: string | string[] }> };

export default async function SignInPage({ searchParams }: Props) {
  const { callbackUrl, error } = await searchParams;
  return <SignIn callbackUrl={typeof callbackUrl === "string" ? callbackUrl : "/"} error={typeof error === "string" ? error : undefined} />;
}
