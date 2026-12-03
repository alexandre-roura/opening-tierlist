import { resetLocalData } from "./resetLocalData";

export function DevReset() {
  const onClick = async () => {
    if (!window.confirm("Effacer toute la progression locale ?")) return;
    await resetLocalData();
    window.location.reload();
  };
  return (
    <button type="button" onClick={onClick}>
      Réinitialiser (dev)
    </button>
  );
}
