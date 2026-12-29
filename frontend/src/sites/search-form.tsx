import { Button, TextInput } from "@mantine/core";
import { type FormEvent, useRef } from "react";
import type { Search } from "./sample-sites";

interface Props {
  initial: Search;
  color: string;
  onSearch: (search: Search) => void;
}

/** The site's search form. Only the city is required. */
export function SearchForm({ initial, color, onSearch }: Props) {
  const arrival = useRef<HTMLInputElement>(null);
  const departure = useRef<HTMLInputElement>(null);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: keyof Search) => String(form.get(name));
    onSearch({
      city: read("city"),
      arrival: read("arrival"),
      departure: read("departure"),
      guests: read("guests"),
    });
  }

  function clearDates(): void {
    arrival.current!.value = "";
    departure.current!.value = "";
  }

  return (
    <form role="search" aria-label="Hotels" className="search-form" onSubmit={submit}>
      <TextInput name="city" label="City" defaultValue={initial.city} required />
      <TextInput
        ref={arrival}
        name="arrival"
        label="Arrival"
        type="date"
        defaultValue={initial.arrival}
      />
      <TextInput
        ref={departure}
        name="departure"
        label="Departure"
        type="date"
        defaultValue={initial.departure}
      />
      <TextInput name="guests" label="Guests" type="number" min={1} defaultValue={initial.guests} />
      <Button type="submit" color={color}>
        Search
      </Button>
      <Button variant="default" onClick={clearDates}>
        Clear dates
      </Button>
    </form>
  );
}
