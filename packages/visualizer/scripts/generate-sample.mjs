// Writes samples/webshop.json: an invented Python web shop, shaped like the engine's output.
// Components list their public signatures. Uses through signatures are derived from them,
// all other uses are listed in USES as "from kind to".
import { writeFileSync } from 'node:fs';

const SCOPES = { developer: 10, team: 20, system: 30 };

const system = (id, file, options, inside = []) => ({ id, file, scope: 'system', ...options, inside });
const team = (id, file, options, inside = []) => ({ id, file, scope: 'team', ...options, inside });
const dev = (id, file, options) => ({ id, file, scope: 'developer', ...options, inside: [] });
const pkg = (name, types) => ({ id: name, scope: 'system', origin: 'package', types, inside: [] });

const COMPONENTS = [
    system('shop.api.StorefrontApi', 'shop/api/app.py', { api: ['create_app(settings: Settings) -> FastAPI'], impl: ['_register_routes', '_error_handler'] }, [
        team('shop.api.catalog.CatalogEndpoints', 'shop/api/catalog.py', { api: ['list_products(query: str, page: int) -> list[Product]', 'get_product(product_id: str) -> Product'] }),
        team('shop.api.cart.CartEndpoints', 'shop/api/cart.py', { api: ['add_item(cart_id: str, product_id: str, quantity: int) -> Cart', 'get_cart(cart_id: str) -> Cart'], impl: ['_load_cart'] }),
        team('shop.api.checkout.CheckoutEndpoints', 'shop/api/checkout.py', { api: ['checkout(cart_id: str, address: Address) -> Order', 'order_status(order_id: str) -> Order'] }),
        team('shop.api.auth.AuthMiddleware', 'shop/api/auth.py', { internal: true, api: ['authenticate(token: str) -> Customer'], impl: ['_decode_token'] }),
    ]),
    system('shop.catalog.CatalogService', 'shop/catalog/service.py', { api: ['search(query: str, page: int) -> list[Product]', 'get(product_id: str) -> Product', 'price_of(product: Product, customer: Customer) -> Money'], impl: ['_paginate'] }, [
        team('shop.catalog.repository.ProductRepository', 'shop/catalog/repository.py', { api: ['find(product_id: str) -> Product', 'save(product: Product) -> None'] }),
        team('shop.catalog.sql.SqlProductRepository', 'shop/catalog/sql.py', { origin: 'variant', api: ['find(product_id: str) -> Product', 'save(product: Product) -> None'], impl: ['_to_row', '_from_row', 'ProductTable'] }),
        team('shop.catalog.search.SearchIndex', 'shop/catalog/search.py', { api: ['query(text: str, limit: int) -> list[str]', 'reindex(product: Product) -> None'] }, [
            dev('shop.catalog.search.QueryBuilder', 'shop/catalog/query.py', { api: ['match(text: str) -> QueryBuilder', 'build() -> dict[str, object]'], impl: ['_escape'] }),
            dev('shop.catalog.search.SynonymTable', 'shop/catalog/synonyms.py', { kind: 'data', props: ['entries: dict[str, list[str]]'], api: ['expand(term: str) -> list[str]'] }),
        ]),
        team('shop.catalog.pricing.PricingService', 'shop/catalog/pricing.py', { api: ['price(product: Product, customer: Customer) -> Money'], impl: ['_best_discount'] }, [
            dev('shop.catalog.pricing.DiscountRule', 'shop/catalog/discounts.py', { api: ['applies(product: Product, customer: Customer) -> bool', 'discount(price: Money) -> Money'] }),
            dev('shop.catalog.pricing.SeasonalDiscount', 'shop/catalog/discounts.py', { origin: 'variant', api: ['applies(product: Product, customer: Customer) -> bool', 'discount(price: Money) -> Money'], impl: ['_in_season'] }),
            dev('shop.catalog.pricing.LoyaltyDiscount', 'shop/catalog/discounts.py', { origin: 'variant', api: ['applies(product: Product, customer: Customer) -> bool', 'discount(price: Money) -> Money'] }),
        ]),
    ]),
    system('shop.ordering.OrderService', 'shop/ordering/service.py', { api: ['place(cart: Cart, customer: Customer, address: Address) -> Order', 'cancel(order_id: str) -> None', 'get(order_id: str) -> Order'], impl: ['_validate_cart', '_order_number'] }, [
        team('shop.ordering.repository.OrderRepository', 'shop/ordering/repository.py', { api: ['find(order_id: str) -> Order', 'save(order: Order) -> None'] }),
        team('shop.ordering.sql.SqlOrderRepository', 'shop/ordering/sql.py', { origin: 'variant', api: ['find(order_id: str) -> Order', 'save(order: Order) -> None'], impl: ['OrderTable', '_to_row', '_from_row'] }),
        team('shop.ordering.workflow.CheckoutWorkflow', 'shop/ordering/workflow.py', { api: ['run(order: Order) -> Order'], impl: ['_roll_back'] }, [
            dev('shop.ordering.steps.CheckoutStep', 'shop/ordering/steps.py', { api: ['execute(order: Order) -> None', 'undo(order: Order) -> None'] }),
            dev('shop.ordering.steps.ReserveStockStep', 'shop/ordering/steps.py', { origin: 'variant', api: ['execute(order: Order) -> None', 'undo(order: Order) -> None'] }),
            dev('shop.ordering.steps.CapturePaymentStep', 'shop/ordering/steps.py', { origin: 'variant', api: ['execute(order: Order) -> None', 'undo(order: Order) -> None'] }),
            dev('shop.ordering.steps.CreateShipmentStep', 'shop/ordering/steps.py', { origin: 'variant', api: ['execute(order: Order) -> None', 'undo(order: Order) -> None'] }),
        ]),
        team('shop.ordering.state.OrderStateMachine', 'shop/ordering/state.py', { internal: true, api: ['advance(order: Order, event: str) -> None', 'can_cancel(order: Order) -> bool'], impl: ['_TRANSITIONS'] }),
    ]),
    system('shop.payment.PaymentService', 'shop/payment/service.py', { api: ['charge(order: Order) -> Receipt', 'refund(receipt: Receipt, amount: Money) -> None'], impl: ['_idempotency_key'] }, [
        team('shop.payment.gateway.PaymentGateway', 'shop/payment/gateway.py', { api: ['authorize(amount: Money, token: str) -> str', 'capture(authorization: str) -> Receipt', 'refund(receipt: Receipt, amount: Money) -> None'] }),
        team('shop.payment.stripe.StripeGateway', 'shop/payment/stripe.py', { origin: 'variant', api: ['authorize(amount: Money, token: str) -> str', 'capture(authorization: str) -> Receipt', 'refund(receipt: Receipt, amount: Money) -> None'], impl: ['_to_cents'] }),
        team('shop.payment.paypal.PaypalGateway', 'shop/payment/paypal.py', { origin: 'variant', api: ['authorize(amount: Money, token: str) -> str', 'capture(authorization: str) -> Receipt', 'refund(receipt: Receipt, amount: Money) -> None'], impl: ['_access_token', '_post'] }),
        team('shop.payment.retry.RetryPolicy', 'shop/payment/retry.py', { origin: 'promoted', internal: true, promotion: { reason: 'shared implementation', usedBy: ['StripeGateway', 'PaypalGateway'] }, props: ['attempts: int', 'backoff: timedelta'], api: ['delay(attempt: int) -> timedelta'] }),
        team('shop.payment.fraud.FraudCheck', 'shop/payment/fraud.py', { api: ['assess(order: Order) -> RiskScore'] }, [
            dev('shop.payment.fraud.RiskScore', 'shop/payment/risk.py', { kind: 'data', props: ['value: float', 'reasons: list[str]'] }),
            dev('shop.payment.fraud.VelocityRule', 'shop/payment/rules.py', { api: ['score(customer: Customer) -> float'], impl: ['_recent_orders'] }),
            dev('shop.payment.fraud.AddressRule', 'shop/payment/rules.py', { api: ['score(address: Address) -> float'] }),
        ]),
    ]),
    system('shop.inventory.InventoryService', 'shop/inventory/service.py', { api: ['reserve(order: Order) -> None', 'release(order: Order) -> None', 'available(product: Product) -> int'] }, [
        team('shop.inventory.stock.StockLedger', 'shop/inventory/stock.py', { api: ['level(product: Product) -> int', 'book(product: Product, quantity: int) -> None'], impl: ['StockTable'] }),
        team('shop.inventory.reservation.ReservationManager', 'shop/inventory/reservation.py', { api: ['hold(order: Order, until: datetime) -> None', 'release(order: Order) -> None'], impl: ['_expire'] }),
        team('shop.inventory.warehouse.WarehouseSync', 'shop/inventory/warehouse.py', { api: ['pull() -> None'], impl: ['_parse_feed'] }),
    ]),
    system('shop.shipping.ShippingService', 'shop/shipping/service.py', { api: ['ship(order: Order) -> Shipment', 'track(shipment: Shipment) -> str'], impl: ['_choose_carrier'] }, [
        team('shop.shipping.carrier.Carrier', 'shop/shipping/carrier.py', { api: ['quote(address: Address, grams: int) -> Money', 'book(shipment: Shipment) -> str'] }),
        team('shop.shipping.dhl.DhlCarrier', 'shop/shipping/dhl.py', { origin: 'variant', api: ['quote(address: Address, grams: int) -> Money', 'book(shipment: Shipment) -> str'], impl: ['_zone'] }),
        team('shop.shipping.ups.UpsCarrier', 'shop/shipping/ups.py', { origin: 'variant', api: ['quote(address: Address, grams: int) -> Money', 'book(shipment: Shipment) -> str'] }),
        team('shop.shipping.labels.LabelPrinter', 'shop/shipping/labels.py', { internal: true, api: ['render(shipment: Shipment) -> bytes'] }),
    ]),
    system('shop.notification.NotificationService', 'shop/notification/service.py', { api: ['order_confirmed(order: Order) -> None', 'shipment_sent(shipment: Shipment) -> None'] }, [
        team('shop.notification.channel.Channel', 'shop/notification/channel.py', { api: ['send(customer: Customer, subject: str, body: str) -> None'] }),
        team('shop.notification.email.EmailChannel', 'shop/notification/email.py', { origin: 'variant', api: ['send(customer: Customer, subject: str, body: str) -> None'], impl: ['_connect'] }),
        team('shop.notification.sms.SmsChannel', 'shop/notification/sms.py', { origin: 'variant', api: ['send(customer: Customer, subject: str, body: str) -> None'] }),
        team('shop.notification.templates.TemplateRenderer', 'shop/notification/templates.py', { internal: true, api: ['render(name: str, values: dict[str, object]) -> str'] }),
    ]),
    system('shop.customer.CustomerService', 'shop/customer/service.py', { api: ['register(email: str, password: str) -> Customer', 'get(customer_id: str) -> Customer', 'verify(email: str, password: str) -> Customer | None'] }, [
        team('shop.customer.repository.CustomerRepository', 'shop/customer/repository.py', { api: ['find(customer_id: str) -> Customer', 'save(customer: Customer) -> None'], impl: ['CustomerTable'] }),
        team('shop.customer.passwords.PasswordHasher', 'shop/customer/passwords.py', { internal: true, api: ['hash(password: str) -> str', 'matches(password: str, hashed: str) -> bool'] }),
        team('shop.customer.loyalty.LoyaltyProgram', 'shop/customer/loyalty.py', { api: ['tier(customer: Customer) -> str', 'collect(order: Order) -> None'] }),
    ]),
    system('shop.model.Order', 'shop/model/order.py', { kind: 'data', props: ['id: str', 'customer: Customer', 'lines: list[OrderLine]', 'address: Address', 'total: Money', 'status: str'] }, [
        team('shop.model.OrderLine', 'shop/model/order.py', { kind: 'data', props: ['product: Product', 'quantity: int', 'price: Money'] }),
    ]),
    system('shop.model.Cart', 'shop/model/cart.py', { kind: 'data', props: ['id: str', 'items: dict[str, int]'], api: ['total_items() -> int'] }),
    system('shop.model.Product', 'shop/model/product.py', { kind: 'data', props: ['id: str', 'title: str', 'price: Money', 'grams: int'] }),
    system('shop.model.Customer', 'shop/model/customer.py', { kind: 'data', props: ['id: str', 'email: str', 'addresses: list[Address]'] }),
    system('shop.model.Money', 'shop/model/money.py', { kind: 'data', origin: 'promoted', promotion: { reason: 'shared signature', usedBy: ['Order', 'Product', 'PaymentService'] }, props: ['amount: Decimal', 'currency: str'], api: ['add(other: Money) -> Money'] }),
    system('shop.model.Address', 'shop/model/address.py', { kind: 'data', origin: 'promoted', promotion: { reason: 'shared signature', usedBy: ['Order', 'Customer'] }, props: ['street: str', 'city: str', 'country: str'] }),
    system('shop.payment.Receipt', 'shop/payment/receipt.py', { kind: 'data', props: ['id: str', 'order_id: str', 'paid: Money', 'at: datetime'] }),
    system('shop.shipping.Shipment', 'shop/shipping/shipment.py', { kind: 'data', props: ['id: str', 'order: Order', 'tracking_code: str | None'] }),
    system('shop.legacy.CsvImporter', 'shop/legacy/csv_importer.py', { origin: 'promoted', promotion: { reason: 'unreached', usedBy: [] }, api: ['run(path: str) -> int'], impl: ['_parse_line'] }),
    system('shop.core.Logger', 'shop/core/logging.py', { kind: 'ambient', api: ['info(message: str) -> None', 'error(message: str) -> None'] }),
    system('shop.core.Settings', 'shop/core/settings.py', { kind: 'ambient', props: ['database_url: str', 'stripe_key: str', 'smtp_host: str'] }),
    system('shop.core.Database', 'shop/core/database.py', { kind: 'ambient', api: ['session() -> Session'], impl: ['_engine'] }),
    pkg('fastapi', ['fastapi.FastAPI', 'fastapi.APIRouter']),
    pkg('sqlalchemy', ['sqlalchemy.orm.Session', 'sqlalchemy.orm.DeclarativeBase']),
    pkg('stripe', ['stripe.StripeClient']),
    pkg('httpx', ['httpx.Client']),
    pkg('jinja2', ['jinja2.Environment']),
    pkg('opensearchpy', ['opensearchpy.OpenSearch']),
    pkg('reportlab', []),
    pkg('stdlib', ['decimal.Decimal', 'datetime.datetime', 'datetime.timedelta', 'smtplib.SMTP', 'csv.DictReader', 'enum.Enum']),
];

const USES = `
StorefrontApi._register_routes call CatalogEndpoints
StorefrontApi._register_routes call CartEndpoints
StorefrontApi._register_routes call CheckoutEndpoints
StorefrontApi.create_app call AuthMiddleware
StorefrontApi.create_app call FastAPI
StorefrontApi._error_handler call Logger.error
CatalogEndpoints.list_products call CatalogService.search
CatalogEndpoints.get_product call CatalogService.get
CatalogEndpoints.list_products call APIRouter
CartEndpoints.add_item call CatalogService.get
CartEndpoints.add_item call InventoryService.available
CartEndpoints._load_cart call Cart
CheckoutEndpoints.checkout call OrderService.place
CheckoutEndpoints.order_status call OrderService.get
CheckoutEndpoints.checkout call CustomerService.get
AuthMiddleware.authenticate call CustomerService.verify
AuthMiddleware.authenticate call PasswordHasher.matches
CatalogService.search call SearchIndex.query
CatalogService.search call ProductRepository.find
CatalogService.get call ProductRepository.find
CatalogService.price_of call PricingService.price
SqlProductRepository supertype ProductRepository
SqlProductRepository.find call Database.session
SqlProductRepository.save call Database.session
SqlProductRepository.ProductTable supertype DeclarativeBase
SearchIndex.query call QueryBuilder
SearchIndex.query call QueryBuilder.build
SearchIndex.query call OpenSearch
SearchIndex.reindex call OpenSearch
QueryBuilder.match call SynonymTable.expand
PricingService._best_discount call DiscountRule.applies
PricingService.price call DiscountRule.discount
PricingService.price call SeasonalDiscount
PricingService.price call LoyaltyDiscount
SeasonalDiscount supertype DiscountRule
LoyaltyDiscount supertype DiscountRule
LoyaltyDiscount.applies call LoyaltyProgram.tier
OrderService.place call CheckoutWorkflow.run
OrderService.place call OrderRepository.save
OrderService.get call OrderRepository.find
OrderService.cancel call OrderStateMachine.can_cancel
OrderService.cancel call PaymentService.refund
OrderService.cancel call InventoryService.release
OrderService._validate_cart call CatalogService.price_of
OrderService.place call NotificationService.order_confirmed
OrderService.place call Logger.info
SqlOrderRepository supertype OrderRepository
SqlOrderRepository.find call Database.session
SqlOrderRepository.save call Database.session
SqlOrderRepository.OrderTable supertype DeclarativeBase
CheckoutWorkflow.run call CheckoutStep.execute
CheckoutWorkflow._roll_back call CheckoutStep.undo
CheckoutWorkflow.run call ReserveStockStep
CheckoutWorkflow.run call CapturePaymentStep
CheckoutWorkflow.run call CreateShipmentStep
CheckoutWorkflow.run call OrderStateMachine.advance
ReserveStockStep supertype CheckoutStep
CapturePaymentStep supertype CheckoutStep
CreateShipmentStep supertype CheckoutStep
ReserveStockStep.execute call InventoryService.reserve
ReserveStockStep.undo call InventoryService.release
CapturePaymentStep.execute call PaymentService.charge
CapturePaymentStep.undo call PaymentService.refund
CreateShipmentStep.execute call ShippingService.ship
OrderStateMachine.advance access Order.status
PaymentService.charge call FraudCheck.assess
PaymentService.charge call PaymentGateway.authorize
PaymentService.charge call PaymentGateway.capture
PaymentService.refund call PaymentGateway.refund
PaymentService.charge call Logger.info
StripeGateway supertype PaymentGateway
PaypalGateway supertype PaymentGateway
StripeGateway.capture call StripeClient
StripeGateway.capture call RetryPolicy.delay
StripeGateway.authorize access Settings.stripe_key
StripeGateway._to_cents access Money.amount
PaypalGateway._post call Client
PaypalGateway._post call RetryPolicy.delay
FraudCheck.assess call VelocityRule.score
FraudCheck.assess call AddressRule.score
VelocityRule._recent_orders call OrderRepository.find
InventoryService.reserve call ReservationManager.hold
InventoryService.release call ReservationManager.release
InventoryService.available call StockLedger.level
ReservationManager.hold call StockLedger.book
ReservationManager._expire call Logger.info
StockLedger.book call Database.session
StockLedger.StockTable supertype DeclarativeBase
WarehouseSync.pull call Client
WarehouseSync.pull call StockLedger.book
ShippingService._choose_carrier call Carrier.quote
ShippingService.ship call Carrier.book
ShippingService.ship call LabelPrinter.render
ShippingService.ship call NotificationService.shipment_sent
DhlCarrier supertype Carrier
UpsCarrier supertype Carrier
DhlCarrier.book call Client
UpsCarrier.book call Client
LabelPrinter.render access Order.address
LabelPrinter.render call reportlab
NotificationService.order_confirmed call Channel.send
NotificationService.shipment_sent call Channel.send
NotificationService.order_confirmed call TemplateRenderer.render
NotificationService.shipment_sent call TemplateRenderer.render
EmailChannel supertype Channel
SmsChannel supertype Channel
EmailChannel._connect call SMTP
EmailChannel._connect access Settings.smtp_host
SmsChannel.send call Client
TemplateRenderer.render call Environment
CustomerService.register call PasswordHasher.hash
CustomerService.verify call PasswordHasher.matches
CustomerService.register call CustomerRepository.save
CustomerService.get call CustomerRepository.find
CustomerRepository.find call Database.session
CustomerRepository.CustomerTable supertype DeclarativeBase
LoyaltyProgram.collect call CustomerRepository.save
LoyaltyProgram.collect access Order.total
CsvImporter.run call DictReader
Database._engine access Settings.database_url
Money.add access Money.amount
`;

const shortName = (id) => id.slice(id.lastIndexOf('.') + 1);
const flat = [];
const collect = (component) => (flat.push(component), component.inside.forEach(collect));
COMPONENTS.forEach(collect);

// Declaration ids by the short names used above: "Order", "Order.total", "StockLedger.StockTable", ...
const declarations = new Map();
function declare(key, declaration) {
    if (declarations.has(key)) throw new Error(`Duplicate name ${key}`);
    declarations.set(key, declaration);
}
for (const component of flat) {
    if (component.origin === 'package') {
        declare(component.id, { id: component.id, component });
        for (const type of component.types) declare(shortName(type), { id: type, component });
        continue;
    }
    const name = shortName(component.id);
    component.line = 12;
    declare(name, { id: component.id, component, line: component.line });
    let line = component.line + 3;
    for (const text of component.props ?? []) {
        const member = text.slice(0, text.indexOf(':'));
        declare(`${name}.${member}`, { id: `${component.id}.${member}`, component, line: line++ });
    }
    for (const text of component.api ?? []) {
        const member = text.slice(0, text.indexOf('('));
        declare(`${name}.${member}`, { id: `${component.id}.${member}`, component, line: (line += 9) });
    }
    for (const member of component.impl ?? []) {
        declare(`${name}.${member}`, { id: `${component.id}.${member}`, component, line: (line += 11) });
    }
}

const reference = (file, line, column, width, height = 0) => ({
    file: `src/${file}`,
    startLine: line,
    startColumn: column,
    endLine: line + height,
    endColumn: column + width,
});

function typeIds(typeStr) {
    const names = typeStr.match(/\w+/g) ?? [];
    return [...new Set(names.map((name) => (name === 'None' ? 'none' : (declarations.get(name)?.id ?? name))))].sort();
}

const uses = new Map(flat.map((component) => [component, []]));
function addUse(kind, from, to, column) {
    if (from.component === to.component) return;
    const list = uses.get(from.component);
    const offset = kind === 'signature' || kind === 'supertype' ? 0 : 1 + (list.length % 7);
    list.push({
        target: to.component.id,
        kind,
        from: from.id,
        to: to.id,
        reference: reference(from.component.file, from.line + offset, column, shortName(to.id).length),
    });
}

function signature(component) {
    const name = shortName(component.id);
    const members = [];
    const typed = (declaration, typeStr) => {
        for (const type of typeStr.match(/\w+/g) ?? []) {
            const target = declarations.get(type);
            if (target) addUse('signature', declaration, target, 9);
        }
        return { types: typeIds(typeStr), typeStr };
    };
    for (const text of component.props ?? []) {
        const [member, typeStr] = text.split(/: (.*)/);
        const declaration = declarations.get(`${name}.${member}`);
        members.push({
            type: 'property',
            id: declaration.id,
            name: member,
            ...typed(declaration, typeStr),
            reference: reference(component.file, declaration.line, 5, text.length),
        });
    }
    for (const text of component.api ?? []) {
        const [, member, parameters, returnTypeStr] = text.match(/^(\w+)\((.*)\) -> (.*)$/);
        const declaration = declarations.get(`${name}.${member}`);
        members.push({
            type: 'function',
            id: declaration.id,
            name: member,
            parameters: parameters
                ? parameters.split(/, (?=\w+:)/).map((parameter) => {
                      const [parameterName, typeStr] = parameter.split(/: (.*)/);
                      return { name: parameterName, ...typed(declaration, typeStr) };
                  })
                : [],
            returnTypes: typed(declaration, returnTypeStr).types,
            returnTypeStr,
            isConstructor: false,
            reference: reference(component.file, declaration.line, 5, text.length, 7),
        });
    }
    return { id: component.id, name, members, reference: reference(component.file, component.line, 1, 40, 60) };
}

const closures = new Map(
    flat.map((component) => [
        component,
        component.origin === 'package'
            ? component.types.map((id) => ({ id, name: shortName(id), members: [] })).sort(byId)
            : [signature(component)],
    ]),
);

for (const line of USES.trim().split('\n')) {
    const [from, kind, to] = line.split(' ');
    for (const key of [from, to]) if (!declarations.has(key)) throw new Error(`Unknown name ${key}`);
    addUse(kind, declarations.get(from), declarations.get(to), kind === 'supertype' ? 7 : 13);
}

function byId(a, b) {
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
const byPosition = (a, b) =>
    a.reference.startLine - b.reference.startLine || (a.to < b.to ? -1 : 1) || a.reference.startColumn - b.reference.startColumn;

function build(component) {
    const isPackage = component.origin === 'package';
    const kind = component.kind ?? (isPackage ? undefined : 'service');
    return {
        id: component.id,
        name: component.id === 'stdlib' ? 'Python standard library' : shortName(component.id),
        ...(kind && { kind }),
        scope: component.scope,
        internal: component.internal ?? false,
        external: isPackage,
        origin: component.origin ?? 'contract',
        ...(component.promotion && {
            promotion: {
                reason: component.promotion.reason,
                usedBy: component.promotion.usedBy.map((name) => declarations.get(name).id).sort(),
            },
        }),
        closure: closures.get(component),
        implementation: (component.impl ?? [])
            .map((member) => {
                const { id, line } = declarations.get(`${shortName(component.id)}.${member}`);
                return { id, reference: reference(component.file, line, 5, 30, 8) };
            })
            .sort(byId),
        components: component.inside.map(build).sort(byId),
        uses: uses.get(component).sort(byPosition),
    };
}

const document = {
    formatVersion: '0.1',
    revision: '4f1c9a7e2b80d35566c0a1f7be92d4470c3e8a15',
    scopes: SCOPES,
    components: COMPONENTS.map(build).sort(byId),
    unassigned: [{ id: 'shop.core.text.slugify', reference: reference('shop/core/text.py', 8, 1, 30, 6) }],
};
writeFileSync(new URL('../samples/webshop.json', import.meta.url), JSON.stringify(document, null, 2) + '\n');
console.log(`${flat.length} components, ${[...uses.values()].flat().length} uses`);
