from __future__ import annotations

from dataclasses import dataclass, field
from email.errors import BoundaryError

from arch_typing.facts.vast import Class, Function, Unknown, Vast, Namespace

__all__ = ["infer_components", "ComponentMember"]


@dataclass
class Contract:
    class_: Class
    root_contracts: list[Contract] = field(default_factory=list)


@dataclass
class ContractImplementation:
    class_: Class
    contracts: list[Contract]


@dataclass
class BoundaryLink:
    class_: Class
    boundary_owners: list[ContractImplementation]


@dataclass
class ComponentMember:
    class_: Class
    component_ids: set[str]


@dataclass
class InferenceEngine:
    contracts: dict[str, Contract] = field(default_factory=dict)
    root_implementations: dict[str, ContractImplementation] = field(default_factory=dict)
    implementations: dict[str, ContractImplementation] = field(default_factory=dict)
    boundary_links: dict[str, BoundaryLink] = field(default_factory=dict)

    def infer_components(self, vast: Vast) -> dict[str, ComponentMember]:
        self._step1_gather_contracts(vast)
        self._step2_gather_root_implementations(vast)
        self._step3_gather_contract_extensions()
        self._step4_gather_implementations(vast)
        self._step5_find_instantiating_contract_implementations(vast)
        return self._step6_resolve_to_component_ids()

    def _step1_gather_contracts(self, vast: Vast) -> None:
        for class_ in vast.classes.values():
            if class_.is_contract:
                self.contracts[class_.fullname] = Contract(class_)

    def _step2_gather_root_implementations(self, vast: Vast) -> None:
        for class_ in vast.classes.values():
            implemented_contracts = _gather_implemented_contracts(class_, self.contracts)
            if implemented_contracts:
                self.root_implementations[class_.fullname] = ContractImplementation(class_, implemented_contracts)

    def _step3_gather_contract_extensions(self) -> None:
        def add_type(root_contract: Contract, type_: Class | Unknown) -> None:
            if isinstance(type_, Unknown):
                msg = f"Unknown type '{type_.fullname}' used for contract!"
                raise ValueError(msg)
            root_contract_root_namespace = root_contract.class_.fullname.split(".")[0]
            root_namespace = type_.fullname.split(".")[0]
            if root_namespace == root_contract_root_namespace:
                if type_.fullname not in self.contracts:
                    self.contracts[type_.fullname] = Contract(type_)
                contract = self.contracts[type_.fullname]
                if root_contract not in contract.root_contracts:
                    contract.root_contracts.append(root_contract)
                    add_children(root_contract, contract)

        def add_children(root: Contract, contract: Contract) -> None:
            class_ = contract.class_
            for property_ in class_.properties:
                if property_.is_public:
                    for type_ in property_.types:
                        add_type(root, type_)
            for function in class_.functions:
                if function.is_public:
                    for type_ in function.return_types:
                        add_type(root, type_)
                    for parameter in function.parameters:
                        for type_ in parameter.types:
                            add_type(root, type_)

        for root_contract in list(self.contracts.values()):  # create copy!
            add_children(root_contract, root_contract)

    def _step4_gather_implementations(self, vast: Vast) -> None:
        for class_ in vast.classes.values():
            implemented_contracts = _gather_implemented_contracts(class_, self.contracts)
            if implemented_contracts:
                self.implementations[class_.fullname] = ContractImplementation(class_, implemented_contracts)

    def _step5_find_instantiating_contract_implementations(self, vast: Vast) -> None:
        def find_owning_borders(visited: set[str], function: Function) -> set[str]:
            if function.fullname in visited:
                return set()
            parent_fullname = function.fullname[: function.fullname.rfind(".")]
            if parent_fullname in self.implementations:
                return {parent_fullname}
            visited.add(function.fullname)

            owning_borders: set[str] = set()
            for caller in function.called_by.values():
                match caller:
                    case Function():
                        owning_borders.update(find_owning_borders(visited, caller))
                    case Class():
                        for method in caller.functions:
                            if method.is_constructor:
                                owning_borders.update(find_owning_borders(visited, method))
                    case Namespace():
                        pass  # only potentially interesting for secondary association detection
                    case Unknown():
                        pass  # uncertainty++
            return owning_borders

        contract_roots = {contract.split(".")[0] for contract in self.contracts.keys()}
        for class_ in vast.classes.values():
            if class_.fullname.split(".")[0] not in contract_roots:
                continue
            if class_.fullname in self.root_implementations:
                self.boundary_links[class_.fullname] = BoundaryLink(class_, [self.implementations[class_.fullname]])
            else:
                owning_borders: set[str] = set()
                for function in class_.functions:
                    if function.is_constructor:
                        owning_borders.update(find_owning_borders(set(), function))
                self.boundary_links[class_.fullname] = BoundaryLink(
                    class_, [self.implementations[border] for border in owning_borders]
                )

    def _step6_resolve_to_component_ids(self) -> dict[str, ComponentMember]:
        def find_linked_boundaries(visited: set[str], candidate: BoundaryLink) -> set[str]:
            if candidate.class_.fullname in visited:
                return set()
            if candidate.class_.fullname in self.root_implementations:
                return {candidate.class_.fullname}
            component_ids: set[str] = set()
            for owning_border in candidate.boundary_owners:
                component_ids.update(
                    find_linked_boundaries(visited, self.boundary_links[owning_border.class_.fullname])
                )
            return component_ids

        component_members: dict[str, ComponentMember] = {}
        for contract in self.implementations.values():
            if len(contract.contracts) == 0:
                component_members[contract.class_.fullname] = ComponentMember(
                    contract.class_, {contract.class_.fullname}
                )
            else:
                component_members[contract.class_.fullname] = ComponentMember(
                    contract.class_, find_linked_boundaries(set(), self.boundary_links[contract.class_.fullname])
                )
        for link in self.boundary_links.values():
            if link.class_.fullname in component_members:
                continue
            component_ids: set[str] = set()
            for owner in link.boundary_owners:
                component_ids.update(component_members[owner.class_.fullname].component_ids)
            component_members[link.class_.fullname] = ComponentMember(link.class_, component_ids)
        return component_members


def _gather_implemented_contracts(class_: Class, contracts: dict[str, Contract]) -> list[Contract]:
    return [contracts[parent.fullname] for parent in class_.inherited_types if parent.fullname in contracts]


def infer_components(vast: Vast) -> dict[str, ComponentMember]:
    return InferenceEngine().infer_components(vast)
