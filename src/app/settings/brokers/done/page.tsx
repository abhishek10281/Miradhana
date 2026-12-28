import { BrokerSignInDone } from "@/components/brokers/BrokerSignInDone";

/** Where a broker's sign-in ends in the pop-up (/settings/brokers/done). Nobody stays here: it closes the pop-up or moves on. */
export default function Done() {
  return <BrokerSignInDone />;
}
