/** Soft breaks preserve the actual text in copied names and accessibility labels. */
export function GardenName({ name }: { name: string }) {
  return (
    <>
      {name.split(/(?<=_)|(?<=[a-z])(?=[A-Z])/).map((part, i) => (
        <>
          {i > 0 && <wbr />}
          {part}
        </>
      ))}
    </>
  );
}
