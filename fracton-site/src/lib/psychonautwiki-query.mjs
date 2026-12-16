export const psychonautWikiIntrospectionQuery = `{
  __type(name: "Substance") {
    fields { name }
  }
}`;

/** Build a compatible substance query for the fields exposed by the live API. */
export const buildPsychonautWikiQuery = (availableFields = []) => {
	const fields = availableFields instanceof Set ? availableFields : new Set(availableFields);
	const approvedField = fields.has('approved') ? '\n    approved' : '';
	return `{
  substances(limit: 1000) {
    name
    commonNames
    url${approvedField}
    summary
    addictionPotential
    crossTolerances
    class {
      chemical
      psychoactive
    }
    tolerance {
      full
      half
      zero
    }
    unsafeInteractions { name }
    dangerousInteractions { name }
    uncertainInteractions { name }
    effects {
      name
      url
    }
    reagents {
      rawName
      results {
        reagent {
          name
          fullName
          shortName
        }
        isPositive
        description
      }
    }
    roas {
      name
      dose {
        units
        threshold
        heavy
        common { min max }
        light { min max }
        strong { min max }
      }
      duration {
        afterglow { min max units }
        comeup { min max units }
        duration { min max units }
        offset { min max units }
        onset { min max units }
        peak { min max units }
        total { min max units }
      }
    }
  }
}`;
};

/* Introspection is optional; without it the baseline query is used. */
export const fetchPsychonautWikiSubstanceFields = async (endpoint, fetchImpl = fetch, headers = {}) => {
	try {
		const response = await fetchImpl(endpoint, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Accept: 'application/json',
				...headers,
			},
			body: JSON.stringify({ query: psychonautWikiIntrospectionQuery }),
		});
		if (!response.ok) return new Set();
		const payload = await response.json();
		if (payload?.errors) return new Set();
		return new Set(
			(payload?.data?.__type?.fields || [])
				.map((field) => typeof field?.name === 'string' ? field.name : '')
				.filter(Boolean),
		);
	} catch {
		return new Set();
	}
};
