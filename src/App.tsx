import { FinanceRoot } from "./finance/FinanceApp";
import { UpdateNotice } from "./pwa/UpdateNotice";
import { Toaster } from "./components/ui/sonner";

export default function App() {
  return (
    <>
      <FinanceRoot />
      <UpdateNotice />
      <Toaster />
    </>
  );
}
