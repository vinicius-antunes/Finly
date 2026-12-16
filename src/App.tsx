import { FinanceRoot } from "./finance/FinanceApp";
import { UpdateNotice } from "./pwa/UpdateNotice";
import { Toaster } from "./components/ui/sonner";
import { ConfirmHost } from "./components/ui/confirm-dialog";

export default function App() {
  return (
    <>
      <FinanceRoot />
      <UpdateNotice />
      <Toaster />
      <ConfirmHost />
    </>
  );
}
