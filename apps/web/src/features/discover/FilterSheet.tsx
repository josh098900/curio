import { CATEGORIES } from "@curio/contracts";
import { useEffect, useId, useRef, useState } from "react";
import {
  DAYS,
  DISTANCES_KM,
  HOSTS,
  NO_FILTERS,
  type Filters,
} from "@/shared/filters";
import { Button } from "@/shared/ui/Button";
import { CategoryChoice, Choice, Choices } from "@/shared/ui/choices";
import { TextField } from "@/shared/ui/fields";
import styles from "./FilterSheet.module.css";

type FilterProps = {
  filters: Filters;
  change: (changed: Partial<Filters>) => void;
};

/** S14: what to look for (FR-ACT-03). Nothing changes until Show activities. */
export function FilterSheet({
  filters,
  onShow,
  onClose,
}: {
  filters: Filters;
  onShow: (filters: Filters) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState(filters);
  const parts: FilterProps = {
    filters: draft,
    change: (changed) => setDraft({ ...draft, ...changed }),
  };

  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className={styles.dialog}
    >
      <form
        className={styles.sheet}
        onSubmit={(event) => {
          event.preventDefault();
          dialog.current?.close();
          onShow(draft);
        }}
      >
        <div className={styles.head}>
          <h2 id={titleId}>Filters</h2>
          <Button variant="text" onClick={() => dialog.current?.close()}>
            Close
          </Button>
        </div>
        <div className={styles.filters}>
          <DateFilter {...parts} />
          <CategoryFilter {...parts} />
          <DistanceFilter {...parts} />
          <HostTypeFilter {...parts} />
        </div>
        <div className={styles.foot}>
          <Button variant="secondary" onClick={() => setDraft(NO_FILTERS)}>
            Clear all
          </Button>
          <Button type="submit">Show activities</Button>
        </div>
      </form>
    </dialog>
  );
}

/** Browsers take longer years, which the search doesn't. */
const LAST_DATE = "9999-12-31";
const DATES = { ...DAYS, dates: "Choose dates" };

function DateFilter({ filters: { when, from, to }, change }: FilterProps) {
  return (
    <>
      <Choices label="Date">
        <Choice
          name="when"
          checked={when === null}
          onChange={() => change({ when: null })}
        >
          Any day
        </Choice>
        {(Object.keys(DATES) as (keyof typeof DATES)[]).map((option) => (
          <Choice
            key={option}
            name="when"
            checked={when === option}
            onChange={() => change({ when: option })}
          >
            {DATES[option]}
          </Choice>
        ))}
      </Choices>
      {when === "dates" && (
        <div className={styles.dates}>
          <TextField
            label="From"
            type="date"
            max={LAST_DATE}
            value={from}
            onChange={(event) => change({ from: event.target.value })}
          />
          <TextField
            label="To"
            type="date"
            max={LAST_DATE}
            value={to}
            onChange={(event) => change({ to: event.target.value })}
          />
        </div>
      )}
    </>
  );
}

function CategoryFilter({ filters: { categories }, change }: FilterProps) {
  return (
    <Choices
      many
      label="Category"
      hint="Choose as many as you like. None means all."
    >
      {CATEGORIES.map((category) => (
        <CategoryChoice
          key={category}
          type="checkbox"
          category={category}
          checked={categories.includes(category)}
          onChange={(event) =>
            change({
              categories: CATEGORIES.filter((one) =>
                one === category
                  ? event.target.checked
                  : categories.includes(one),
              ),
            })
          }
        />
      ))}
    </Choices>
  );
}

function DistanceFilter({ filters: { distanceKm }, change }: FilterProps) {
  return (
    <Choices label="Distance">
      {DISTANCES_KM.map((km) => (
        <Choice
          key={km}
          name="within"
          checked={distanceKm === km}
          onChange={() => change({ distanceKm: km })}
        >
          <span className={styles.distance}>{km} km</span>
        </Choice>
      ))}
    </Choices>
  );
}

function HostTypeFilter({ filters: { host }, change }: FilterProps) {
  return (
    <Choices label="Hosted by">
      <Choice
        name="host"
        checked={host === null}
        onChange={() => change({ host: null })}
      >
        Anyone
      </Choice>
      {(Object.keys(HOSTS) as (keyof typeof HOSTS)[]).map((option) => (
        <Choice
          key={option}
          name="host"
          checked={host === option}
          onChange={() => change({ host: option })}
        >
          {HOSTS[option]}
        </Choice>
      ))}
    </Choices>
  );
}
